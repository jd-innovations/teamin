import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

/**
 * "Take photo" with the iPhone camera (expo-image-picker). Offered on iOS only, from build 1.0.3,
 * which declares NSCameraUsageDescription. Older binaries never run this code: OTA updates target
 * runtime 1.0.3 (runtimeVersion follows the app version). Web keeps the photo library / file picker.
 *
 * quality < 1 makes iOS re-encode to JPEG, and exif: false keeps metadata (including location) out
 * of the result, the same as the library pickers.
 */
export const canTakePhoto = Platform.OS === 'ios';

export interface TakenPhoto {
  uri: string;
  width: number;
  height: number;
}

/** The photo, 'denied' when camera access is off, or null when cancelled or unavailable. */
export async function takePhoto(options: { allowsEditing?: boolean; aspect?: [number, number] } = {}): Promise<TakenPhoto | 'denied' | null> {
  if (!canTakePhoto) return null;
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) return 'denied';
  try {
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8, exif: false, ...options });
    const asset = result.canceled ? null : result.assets[0];
    return asset ? { uri: asset.uri, width: asset.width, height: asset.height } : null;
  } catch {
    // No camera (simulator) or the camera couldn't start.
    return null;
  }
}

export const CAMERA_DENIED_TEXT = 'Allow camera access for TeamIn in Settings to take a photo.';
