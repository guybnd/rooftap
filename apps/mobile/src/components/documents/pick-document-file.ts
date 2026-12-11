// Pick a photo, screenshot or PDF to keep in Documents. Null when cancelled.
// Used by the Files row and an event's tickets.
import { DocumentPicker } from '@/lib/device/document-picker';
import { FileSystem } from '@/lib/device/files';
import { decode } from 'base64-arraybuffer';
import type { DocumentUploadInput } from '@homeup/core';

export async function pickDocumentFile(): Promise<DocumentUploadInput | null> {
  const picked = await DocumentPicker.getDocumentAsync({ type: ['image/*', 'application/pdf'], copyToCacheDirectory: true });
  const asset = picked.canceled ? null : picked.assets?.[0];
  if (!asset) return null;
  const base64 = await FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.Base64 });
  const body = decode(base64);
  return { body, filename: asset.name, mimeType: asset.mimeType ?? 'image/jpeg', sizeBytes: body.byteLength };
}
