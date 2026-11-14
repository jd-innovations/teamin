import { supabase } from '@/lib/supabase';

const BUCKET = 'group-covers';

/**
 * Uploads a picked photo to the group-covers bucket. Storage RLS restricts
 * writes to admins of the group (folder = group id), mirroring the avatars
 * bucket policy. Each upload writes a new file; lib/groups.tsx points
 * cover_image_url at it.
 */
export async function uploadGroupCover(uri: string, groupId: string): Promise<string> {
  if (!supabase) throw new Error('Photo upload needs Supabase configured.');

  const blob = await (await fetch(uri)).blob();
  const ext = blob.type === 'image/png' ? 'png' : blob.type === 'image/webp' ? 'webp' : 'jpg';
  const path = `${groupId}/${Date.now().toString(36)}.${ext}`;

  const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: blob.type || 'image/jpeg', upsert: false });
  if (uploadError) throw uploadError;

  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}
