// Calendar: fill an event from a link or a ticket, the native side of
// apps/web/src/lib/event-parse.ts. Links, photos and PDFs go to
// POST /api/parse-event (AI) through the phone's API client
// (lib/api-client.ts); a calendar file (.ics) is read on
// the device with core's parseIcs.
import { DocumentPicker } from '@/lib/device/document-picker';
import { FileSystem } from '@/lib/device/files';
import { decode } from 'base64-arraybuffer';
import { normalizeParsedEvent, parseIcs, parsedEventFromIcs, type DocumentUploadInput, type ParsedEventDetails } from '@homeup/core';
import { AI_TIMEOUT_MS, api, isNoServerError } from '@/lib/api-client';

export type EventParseResult = { ok: true; details: ParsedEventDetails } | { ok: false; error: string };

async function post(body: Record<string, unknown>): Promise<EventParseResult> {
  try {
    const res = await api.fetch('/api/parse-event', { method: 'POST', body: JSON.stringify(body) }, { timeoutMs: AI_TIMEOUT_MS });
    const data = await res.json().catch(() => null);
    if (!res.ok) return { ok: false, error: data?.error ?? "Couldn't read that. Try again." };
    return { ok: true, details: normalizeParsedEvent(data) };
  } catch (err) {
    if (isNoServerError(err)) return { ok: false, error: 'No server configured.' };
    return { ok: false, error: "Couldn't reach the server. Try again." };
  }
}

export function parseEventLink(url: string): Promise<EventParseResult> {
  return post({ url: url.trim() });
}

function isCalendarFile(name: string, mimeType: string | null | undefined): boolean {
  return mimeType === 'text/calendar' || /\.ics$/i.test(name);
}

export interface ParsedTicket {
  result: EventParseResult;
  /** The ticket itself, for keeping in Documents; null for a calendar file (nothing worth keeping). */
  file: DocumentUploadInput | null;
}

/** Pick a ticket (photo, screenshot, PDF or calendar file) and read it. Null when the picker was cancelled. */
export async function pickAndParseTicket(): Promise<ParsedTicket | null> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: ['image/*', 'application/pdf', 'text/calendar', 'application/ics', 'text/x-vcalendar'],
    copyToCacheDirectory: true,
  });
  const asset = picked.canceled ? null : picked.assets?.[0];
  if (!asset) return null;

  if (isCalendarFile(asset.name, asset.mimeType)) {
    const text = await FileSystem.readAsStringAsync(asset.uri);
    const parsed = parseIcs(text);
    return {
      result: parsed ? { ok: true, details: parsedEventFromIcs(parsed, text) } : { ok: false, error: 'No event in that calendar file.' },
      file: null,
    };
  }

  const base64 = await FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.Base64 });
  const mimeType = asset.mimeType ?? 'image/jpeg';
  const dataUrl = `data:${mimeType};base64,${base64}`;
  return {
    result: await post(mimeType === 'application/pdf' ? { pdf: dataUrl } : { images: [dataUrl] }),
    file: uploadInput(asset.name, mimeType, base64),
  };
}

function uploadInput(filename: string, mimeType: string, base64: string): DocumentUploadInput {
  const body = decode(base64);
  return { body, filename, mimeType, sizeBytes: body.byteLength };
}


/** Read an event from a photo or PDF already in Documents ("Add to calendar" there). */
export function parseEventDocument(documentId: string): Promise<EventParseResult> {
  return post({ documentId });
}
