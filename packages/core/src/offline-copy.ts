// What pages say when they need a connection, once for the phone and the web.

/** A page with nothing saved on this device, opened with no connection. */
export const NOT_SAVED_YET = {
  title: 'Not saved on this device yet',
  description: 'You are offline. Open this page once with a connection and it works offline after that.',
} as const;

/**
 * What the offline note says (OfflineNote on the phone and the web), by what it stands next to.
 * `page`: everything on it works from the saved copy, and the app's own Offline chip is not up (it covers this spot). `control`: the button or field beside it does not.
 * The rest name one feature that needs the server.
 */
export const OFFLINE_NOTES = {
  page: 'Offline',
  control: 'Needs a connection',
  assistant: 'The Assistant needs a connection to answer.',
  prices: 'Price checks need a connection.',
  chats: 'Archived chats need a connection to load.',
  map: 'The map needs a connection.',
  bank: 'Bank payments need a connection, so some of this month can be missing.',
  capture: 'Photos, files and recordings need a connection to upload.',
  launcher: 'The faded ones need a connection.',
  settings: 'Most settings need a connection to load or change.',
} as const;

export type OfflineNoteAbout = keyof typeof OFFLINE_NOTES;

/**
 * Notes that stand beside a button or field gated on the device's own network
 * (`isOnline` in each app's data cache). They follow the same thing, so a note
 * never shows next to a button that works, or the other way round.
 */
const ABOUT_A_CONTROL: readonly OfflineNoteAbout[] = ['control', 'launcher', 'capture', 'chats', 'map', 'assistant', 'prices'];

export function offlineNoteText(about: OfflineNoteAbout, now: { reachable: boolean; device: boolean }): string | null {
  // With no network the app's Offline chip already says it, on top of every page.
  if (about === 'page' && !now.device) return null;
  return (ABOUT_A_CONTROL.includes(about) ? now.device : now.reachable) ? null : OFFLINE_NOTES[about];
}
