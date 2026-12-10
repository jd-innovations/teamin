import { readUploadImage, UPLOAD_MAX_SIDE } from '@/lib/uploadImage';
import { supabase } from '@/lib/supabase';
import { UPLOAD_CACHE_SECONDS } from '@/lib/imageSize';

const BUCKET = 'group-covers';

/**
 * Uploads a picked photo to the group-covers bucket. Storage RLS restricts
 * writes to admins of the group (folder = group id), mirroring the avatars
 * bucket policy. Each upload writes a new file; lib/groups.tsx points
 * cover_image_url at it.
 */
export async function uploadGroupCover(uri: string, groupId: string): Promise<string> {
  if (!supabase) throw new Error('Photo upload needs Supabase configured.');

  const image = await readUploadImage(uri, UPLOAD_MAX_SIDE.cover);
  const path = `${groupId}/${Date.now().toString(36)}.${image.ext}`;

  const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, image.body, { contentType: image.contentType, upsert: false, cacheControl: UPLOAD_CACHE_SECONDS });
  if (uploadError) throw uploadError;

  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}
