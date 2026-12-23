// Calendar: fill an event from a link, a ticket or a document (core
// event-reader.ts). Here is only what the phone does: picking and reading a file.
import { decode } from 'base64-arraybuffer';
import { createEventReader, isCalendarFile, readCalendarText, type ReadTicket } from '@homeup/core';
import { api } from '@/lib/api-client';
import { DocumentPicker } from '@/lib/device/document-picker';
import { FileSystem } from '@/lib/device/files';

export const eventReader = createEventReader(api);

/** Picks a ticket (photo, screenshot, PDF or calendar file) and reads it. Null when the picker was cancelled. */
export async function pickAndReadTicket(): Promise<ReadTicket | null> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: ['image/*', 'application/pdf', 'text/calendar', 'application/ics', 'text/x-vcalendar'],
    copyToCacheDirectory: true,
  });
  const asset = picked.canceled ? null : picked.assets?.[0];
  if (!asset) return null;
  if (isCalendarFile(asset.name, asset.mimeType)) return { result: readCalendarText(await FileSystem.readAsStringAsync(asset.uri)), file: null };

  const base64 = await FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.Base64 });
  const mimeType = asset.mimeType ?? 'image/jpeg';
  const body = decode(base64);
  return {
    result: await eventReader.file(`data:${mimeType};base64,${base64}`, mimeType),
    file: { body, filename: asset.name, mimeType, sizeBytes: body.byteLength },
  };
}
