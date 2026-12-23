// What the web and phone screens of the calendar share: labels, options, tones, prop
// types and small helpers. One copy, so a change lands on both
// (apps/web/src/lib/twin-code.test.ts keeps it so).
import type { ParsedEventDetails } from './event-import';

export type EventParseResult = { ok: true; details: ParsedEventDetails } | { ok: false; error: string };
