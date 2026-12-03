import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
// Photos are resized to 1024 px on the device before upload (and kept under 2 MB).
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

export async function resizeToBase64(uri: string, width = 1024): Promise<string> {
  const ctx = ImageManipulator.manipulate(uri);
  ctx.resize({ width });
  const img = await ctx.renderAsync();
  const out = await img.saveAsync({ format: SaveFormat.JPEG, compress: 0.7, base64: true });
  if (!out.base64) throw new Error('Could not read the photo');
  return out.base64;
}

/** Camera on phones (library as fallback and on web), resized for upload. */
export async function takePhoto(): Promise<{ uri: string; b64: string } | null> {
  let r: ImagePicker.ImagePickerResult | null = null;
  if (Platform.OS !== 'web') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (perm.granted) r = await ImagePicker.launchCameraAsync({ quality: 0.8 });
  }
  if (!r || r.canceled) r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
  if (r.canceled || !r.assets[0]) return null;
  return { uri: r.assets[0].uri, b64: await resizeToBase64(r.assets[0].uri) };
}

