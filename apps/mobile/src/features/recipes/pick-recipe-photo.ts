// "Scan a recipe": the phone's half, a photo from the camera or the library,
// read once. The parse and the draft are core's captureRecipe
// (modules/recipes/recipe-capture.ts).
import { decode } from 'base64-arraybuffer';
import type { RecipePhoto } from '@homeup/core';
import { FileSystem } from '@/lib/device/files';
import { ImagePicker } from '@/lib/device/image-picker';

export type PhotoSource = 'camera' | 'library';

/** Null when the person backed out; throws a message to show when the app may not use the camera or library. */
export async function pickRecipePhoto(source: PhotoSource): Promise<RecipePhoto | null> {
  const camera = source === 'camera';
  const allowed = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!allowed.granted) throw new Error(`${camera ? 'Camera' : 'Photo library'} access is needed to scan a recipe.`);

  const picked = await (camera ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync)({ mediaTypes: ['images'], quality: 0.8 });
  const photo = picked.canceled ? undefined : picked.assets?.[0];
  if (!photo) return null;

  const filename = photo.fileName ?? `recipe-scan-${Date.now()}.jpg`;
  const mimeType = photo.mimeType ?? 'image/jpeg';
  const base64 = await FileSystem.readAsStringAsync(photo.uri, { encoding: FileSystem.EncodingType.Base64 });
  const body = decode(base64);
  return {
    dataUrl: `data:${mimeType};base64,${base64}`,
    filename,
    upload: { body, filename, mimeType, sizeBytes: body.byteLength },
  };
}
