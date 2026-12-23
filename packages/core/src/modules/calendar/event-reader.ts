// Reading an event from a link, a ticket or a document in Documents. Links,
// photos and PDFs go to the server's /api/parse-event (AI); a calendar file is
// read on the device. Each app gives its own API client and picks its own file.

import { AI_TIMEOUT_MS, type ApiClient } from '../../api-client';
import type { DocumentUploadInput } from '../documents/documents';
import type { EventParseResult } from './calendar-parts';
import { normalizeParsedEvent, parsedEventFromIcs } from './event-import';
import { parseIcs } from './ics-parser';

/** A ticket as it was read. */
export interface ReadTicket {
  result: EventParseResult;
  /** The ticket itself, to keep in Documents; null for a calendar file, which is not worth keeping. */
  file: DocumentUploadInput | null;
}

export function isCalendarFile(name: string, mimeType: string | null | undefined): boolean {
  return mimeType === 'text/calendar' || /\.ics$/i.test(name);
}

/** Reads the text of a calendar file. */
export function readCalendarText(text: string): EventParseResult {
  const parsed = parseIcs(text);
  return parsed ? { ok: true, details: parsedEventFromIcs(parsed, text) } : { ok: false, error: 'No event in that calendar file.' };
}

export interface EventReader {
  link: (url: string) => Promise<EventParseResult>;
  /** A photo or PDF, as a data URL. */
  file: (dataUrl: string, mimeType: string) => Promise<EventParseResult>;
  /** A photo or PDF that is already in Documents. */
  document: (documentId: string) => Promise<EventParseResult>;
}

export function createEventReader(api: ApiClient): EventReader {
  const read = async (body: Record<string, unknown>): Promise<EventParseResult> => {
    try {
      const res = await api.fetch('/api/parse-event', { method: 'POST', body: JSON.stringify(body) }, { timeoutMs: AI_TIMEOUT_MS });
      const data = (await res.json().catch(() => null /* not JSON: the status decides below */)) as { error?: string } | null;
      if (!res.ok) return { ok: false, error: data?.error ?? "Couldn't read that. Try again." };
      return { ok: true, details: normalizeParsedEvent(data) };
    } catch (err) {
      // Offline or no server: the sheet says so in the answer below.
      if (err instanceof Error && err.message === 'No server configured.') return { ok: false, error: err.message };
      return { ok: false, error: "Couldn't reach the server. Try again." };
    }
  };
  return {
    link: (url) => read({ url: url.trim() }),
    file: (dataUrl, mimeType) => read(mimeType === 'application/pdf' ? { pdf: dataUrl } : { images: [dataUrl] }),
    document: (documentId) => read({ documentId }),
  };
}
