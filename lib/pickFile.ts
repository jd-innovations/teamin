import { requireOptionalNativeModule } from 'expo';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

/**
 * Picks a file for a group's Files section. PDFs need expo-document-picker, a native module that
 * only exists in builds made after it was added (2026-11-23). Older iOS builds fall back to the
 * photo library, so the feature still works there for images. Web always has the document picker.
 */
type DocumentPickerModule = typeof import('expo-document-picker');

const DocumentPicker: DocumentPickerModule | null =
  Platform.OS === 'web' || requireOptionalNativeModule('ExpoDocumentPicker') ? require('expo-document-picker') : null;

export const canPickDocuments = DocumentPicker !== null;

export interface PickedFile {
  uri: string;
  name: string | null;
}

export async function pickGroupFile(): Promise<PickedFile | null> {
  if (DocumentPicker) {
    const result = await DocumentPicker.getDocumentAsync({
      type: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (result.canceled || !result.assets[0]) return null;
    return { uri: result.assets[0].uri, name: result.assets[0].name ?? null };
  }
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) return null;
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
  if (result.canceled || !result.assets[0]) return null;
  return { uri: result.assets[0].uri, name: result.assets[0].fileName ?? null };
}
