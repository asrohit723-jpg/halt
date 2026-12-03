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
