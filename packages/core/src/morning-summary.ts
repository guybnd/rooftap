// The morning summary push's settings, as the apps show them. The push itself
// is built on the server (supabase/functions/_shared/morning-summary.ts, its
// Deno twin; morning-summary.test.ts checks they agree).

export const MORNING_SUMMARY_DEFAULT_AT = '07:30';

/** The quick times over the morning summary's time picker (the picker pick page's chips). */
export const MORNING_SUMMARY_TIMES: readonly string[] = ['06:30', '07:00', '07:30', '08:00'];

export interface MorningSummaryPrefs {
  on: boolean;
  /** "HH:MM" in the person's time zone. */
  at: string;
  /** Quiet days still get a short push. */
  quiet: boolean;
  /** The Assistant writes it (Plus and self-hosted). */
  ai: boolean;
}

export interface MorningSummaryColumns {
  morning_summary?: boolean | null;
  morning_summary_at?: string | null;
  morning_summary_quiet?: boolean | null;
  morning_summary_ai?: boolean | null;
}

/** A person's choices, with the defaults for anything never set: on, 7:30, quiet days too, written by the Assistant. */
export function morningSummaryPrefs(settings: MorningSummaryColumns | null | undefined): MorningSummaryPrefs {
  const at = settings?.morning_summary_at ?? '';
  return {
    on: settings?.morning_summary !== false,
    at: /^([01]\d|2[0-3]):[0-5]\d/.test(at) ? at.slice(0, 5) : MORNING_SUMMARY_DEFAULT_AT,
    quiet: settings?.morning_summary_quiet !== false,
    ai: settings?.morning_summary_ai !== false,
  };
}

/** The user_settings columns for a change to the prefs. */
export function morningSummaryColumns(patch: Partial<MorningSummaryPrefs>): MorningSummaryColumns {
  const out: MorningSummaryColumns = {};
  if (patch.on !== undefined) out.morning_summary = patch.on;
  if (patch.at !== undefined) out.morning_summary_at = patch.at.slice(0, 5);
  if (patch.quiet !== undefined) out.morning_summary_quiet = patch.quiet;
  if (patch.ai !== undefined) out.morning_summary_ai = patch.ai;
  return out;
}

/** "7:30 am" for the settings row. */
export function morningSummaryTimeLabel(at: string): string {
  const [h, m] = at.split(':').map(Number);
  const hr = h % 12 === 0 ? 12 : h % 12;
  return `${hr}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}
