import { supabase } from '@/lib/supabase';

const BUCKET = 'avatars';

/**
 * Uploads a picked photo to the avatars bucket and points the profile at it.
 * Each call writes a new file rather than overwriting; older files are left
 * behind (same tradeoff as marketplace listing photos in Phase 5 — fine at
 * this scale, a cleanup job is a later concern).
 */
export async function uploadAvatar(uri: string, userId: string): Promise<string> {
  if (!supabase) throw new Error('Photo upload needs Supabase configured.');

  const blob = await (await fetch(uri)).blob();
  const ext = blob.type === 'image/png' ? 'png' : blob.type === 'image/webp' ? 'webp' : 'jpg';
  const path = `${userId}/${Date.now().toString(36)}.${ext}`;

  const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: blob.type || 'image/jpeg', upsert: false });
  if (uploadError) throw uploadError;

  const publicUrl = supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;

  const { error: updateError } = await supabase.from('profiles').update({ avatar_url: publicUrl }).eq('id', userId);
  if (updateError) throw updateError;

  return publicUrl;
}
