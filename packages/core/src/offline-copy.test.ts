import { describe, expect, it } from 'vitest';
import { OFFLINE_NOTES, offlineNoteText } from './offline-copy';

describe('offlineNoteText', () => {
  it('beside a button, follows the same thing the button does: the device network', () => {
    expect(offlineNoteText('control', { reachable: false, device: true })).toBeNull();
    expect(offlineNoteText('control', { reachable: false, device: false })).toBe(OFFLINE_NOTES.control);
  });

  it('about what a page shows, follows whether the server answers', () => {
    expect(offlineNoteText('bank', { reachable: false, device: true })).toBe(OFFLINE_NOTES.bank);
    expect(offlineNoteText('bank', { reachable: true, device: true })).toBeNull();
  });

  it('says Offline on a page only when the app-wide chip does not say it already', () => {
    expect(offlineNoteText('page', { reachable: false, device: false })).toBeNull();
    expect(offlineNoteText('page', { reachable: false, device: true })).toBe(OFFLINE_NOTES.page);
    expect(offlineNoteText('page', { reachable: true, device: true })).toBeNull();
  });
});
