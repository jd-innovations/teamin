import { readUploadImage, UPLOAD_MAX_SIDE } from '@/lib/uploadImage';
import { supabase } from '@/lib/supabase';
import { moderationErrorText } from '@/lib/moderation';
import { UPLOAD_CACHE_SECONDS } from '@/lib/imageSize';

const BUCKET = 'avatars';

/**
 * Uploads a picked photo to the avatars bucket and points the profile at it.
 * Each call writes a new file rather than overwriting; older files are left
 * behind (same tradeoff as marketplace listing photos in Phase 5 — fine at
 * this scale, a cleanup job is a later concern).
 */
export async function uploadAvatar(uri: string, userId: string): Promise<string> {
  if (!supabase) throw new Error('Photo upload needs Supabase configured.');

  const image = await readUploadImage(uri, UPLOAD_MAX_SIDE.avatar);
  const path = `${userId}/${Date.now().toString(36)}.${image.ext}`;

  const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, image.body, { contentType: image.contentType, upsert: false, cacheControl: UPLOAD_CACHE_SECONDS });
  if (uploadError) throw uploadError;

  const publicUrl = supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;

  const { error: updateError } = await supabase.from('profiles').update({ avatar_url: publicUrl }).eq('id', userId);
  if (updateError) throw updateError;

  return publicUrl;
}

// ---------------------------------------------------------------------------
// Member profiles (docs/profile-design.md). Other people's profiles are read only through the
// get_profile RPC, which applies blocks and bans; your own details are read directly.
// ---------------------------------------------------------------------------

export const BIO_MAX = 300;
export const CITY_MAX = 60;
export const PROFILE_SPORTS_MAX = 8;

export interface PublicProfile {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  memberSince: string;
  /** null when hidden: you blocked them, they blocked you, or they're banned. */
  bio: string | null;
  city: string | null;
  sports: string[] | null;
  /** Groups you both belong to (empty for your own profile). */
  groupsInCommon: { id: string; name: string }[];
  isSelf: boolean;
  blockedByMe: boolean;
  /** They blocked you or they're banned. Deliberately doesn't say which. */
  unavailable: boolean;
}

export interface ProfileDetails {
  bio: string;
  city: string;
  sports: string[];
}

export interface ProfileUpdate extends ProfileDetails {
  displayName: string;
}

interface ProfileRow {
  id: string;
  display_name: string;
  avatar_url: string | null;
  member_since: string;
  bio: string | null;
  city: string | null;
  sports: string[] | null;
  groups_in_common: { id: string; name: string }[] | null;
  is_self: boolean;
  blocked_by_me: boolean;
  unavailable: boolean;
}

// Mock mode (no Supabase): only your own profile exists, kept in memory.
let mockDetails: ProfileDetails = { bio: '', city: '', sports: [] };

export async function loadPublicProfile(
  userId: string,
  me: { id: string; displayName: string; avatarUrl: string | null },
): Promise<PublicProfile | null> {
  if (!supabase) {
    if (userId !== me.id) return null;
    return { id: me.id, displayName: me.displayName, avatarUrl: me.avatarUrl, memberSince: new Date().toISOString(), ...mockDetails, groupsInCommon: [], isSelf: true, blockedByMe: false, unavailable: false };
  }
  const { data, error } = await supabase.rpc('get_profile', { p_user_id: userId });
  if (error) throw error;
  const r = (data as ProfileRow[] | null)?.[0];
  if (!r) return null;
  return {
    id: r.id,
    displayName: r.display_name,
    avatarUrl: r.avatar_url,
    memberSince: r.member_since,
    bio: r.bio,
    city: r.city,
    sports: r.sports,
    groupsInCommon: r.groups_in_common ?? [],
    isSelf: r.is_self,
    blockedByMe: r.blocked_by_me,
    unavailable: r.unavailable,
  };
}

export async function loadMyDetails(userId: string): Promise<ProfileDetails> {
  if (!supabase) return { ...mockDetails };
  const { data, error } = await supabase.from('profile_details').select('bio, city, sports').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  const row = data as ProfileDetails | null;
  return row ? { bio: row.bio, city: row.city, sports: row.sports ?? [] } : { bio: '', city: '', sports: [] };
}

/**
 * Saves name and details. Details are update-then-insert rather than an upsert: an upsert's
 * conflict branch would also write user_id, which clients aren't granted.
 */
export async function saveProfile(userId: string, input: ProfileUpdate): Promise<void> {
  const details = { bio: input.bio.trim(), city: input.city.trim(), sports: input.sports };
  if (!supabase) {
    mockDetails = details;
    return;
  }
  const { error: nameError } = await supabase.from('profiles').update({ display_name: input.displayName.trim() }).eq('id', userId);
  if (nameError) throw nameError;
  const { data, error } = await supabase.from('profile_details').update(details).eq('user_id', userId).select('user_id');
  if (error) throw error;
  if ((data ?? []).length === 0) {
    const { error: insertError } = await supabase.from('profile_details').insert({ user_id: userId, ...details });
    if (insertError) throw insertError;
  }
}

export function profileErrorText(e: unknown): string {
  const moderation = moderationErrorText(e);
  if (moderation) return moderation;
  const msg = (e as { message?: string } | null)?.message ?? '';
  const code = (e as { code?: string } | null)?.code;
  if (msg.includes('reserved_name')) return "Names can't include words like Admin, Moderator or TeamIn.";
  if (msg.includes('invalid_sports')) return 'Pick up to 8 sports from the list.';
  if (msg.includes('invalid_avatar')) return 'Could not use that photo. Try another one.';
  if (code === '23514') return 'Check the name: 1 to 80 characters.';
  if (msg.includes('banned')) return 'Your account is suspended, so your profile cannot be changed.';
  return 'Could not save. Check your connection and try again.';
}
