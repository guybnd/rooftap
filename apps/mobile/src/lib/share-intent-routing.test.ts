import { describe, expect, it } from 'vitest';
import { ALL_MODULE_IDS, isFeatureEnabled, type ModuleFeatureId } from '@homeup/core';
import {
  resolveShareRoute as resolveWith,
  type MinimalShareIntent,
} from './share-intent-routing';

function intent(overrides: Partial<MinimalShareIntent>): MinimalShareIntent {
  return { type: null, webUrl: null, files: null, ...overrides };
}

function featuresFor(enabled: ReadonlySet<string>) {
  return (id: ModuleFeatureId) => isFeatureEnabled(id, enabled);
}

const allOn = new Set<string>(ALL_MODULE_IDS);
const resolveShareRoute = (i: MinimalShareIntent) => resolveWith(i, featuresFor(allOn));

describe('resolveShareRoute', () => {
  it('routes a shared listing URL to /apartment/new with an encoded listing_url param', () => {
    const decision = resolveShareRoute(
      intent({ type: 'weburl', webUrl: 'https://www.realestate.com.au/property-123' })
    );
    expect(decision).toEqual({
      kind: 'weburl',
      href: '/apartment/new?listing_url=https%3A%2F%2Fwww.realestate.com.au%2Fproperty-123',
    });
  });

  it('routes one or more shared images to the media path with their full file info', () => {
    const files = [
      { path: 'file:///cache/a.jpg', mimeType: 'image/jpeg', fileName: 'a.jpg' },
      { path: 'file:///cache/b.png', mimeType: 'image/png', fileName: 'b.png' },
    ];
    const decision = resolveShareRoute(intent({ type: 'media', files }));
    expect(decision).toEqual({ kind: 'media', files });
  });

  it('routes a single shared image to the media path the same way', () => {
    const files = [{ path: 'file:///cache/a.jpg', mimeType: 'image/jpeg', fileName: 'a.jpg' }];
    const decision = resolveShareRoute(intent({ type: 'media', files }));
    expect(decision).toEqual({ kind: 'media', files });
  });

  it('routes a shared .ics file (by mimeType) to the ics path', () => {
    const icsFile = { path: 'file:///cache/invite.ics', mimeType: 'text/calendar', fileName: 'invite.ics' };
    const decision = resolveShareRoute(intent({ type: 'file', files: [icsFile] }));
    expect(decision).toEqual({ kind: 'ics', file: icsFile });
  });

  it('routes a shared .ics file by extension when the mimeType is generic', () => {
    const icsFile = { path: 'file:///cache/invite.ics', mimeType: 'application/octet-stream', fileName: 'invite.ics' };
    const decision = resolveShareRoute(intent({ type: 'file', files: [icsFile] }));
    expect(decision).toEqual({ kind: 'ics', file: icsFile });
  });

  it('ignores a shared file that is not an .ics (no PDF intent filter is declared, but guard anyway)', () => {
    const decision = resolveShareRoute(
      intent({ type: 'file', files: [{ path: 'file:///cache/doc.pdf', mimeType: 'application/pdf', fileName: 'doc.pdf' }] })
    );
    expect(decision).toEqual({ kind: 'none' });
  });

  it('sends plain text with no link to a new listing (HOUP-263)', () => {
    const decision = resolveShareRoute(intent({ type: 'text', text: ' 12 Smith St, 2 bed, $650 a week\n' }));
    expect(decision).toEqual({ kind: 'text', text: '12 Smith St, 2 bed, $650 a week' });
  });

  it('ignores text that is empty', () => {
    expect(resolveShareRoute(intent({ type: 'text', text: '  ' }))).toEqual({ kind: 'none' });
  });

  it('ignores an empty/null intent', () => {
    expect(resolveShareRoute(intent({}))).toEqual({ kind: 'none' });
  });
});

// Modules (module-features.ts): switch each module off in turn; only the
// destinations that write into it go, and a share with nowhere left to go
// resolves to `unavailable` instead of routing into a switched-off module.
describe('resolveShareRoute with modules switched off', () => {
  const url = intent({ type: 'weburl', webUrl: 'https://example.com/listing' });
  const photo = { path: 'file:///cache/a.jpg', mimeType: 'image/jpeg', fileName: 'a.jpg' };
  const onePhoto = intent({ type: 'media', files: [photo] });
  const twoPhotos = intent({ type: 'media', files: [photo, { ...photo, path: 'file:///cache/b.jpg', fileName: 'b.jpg' }] });
  const ics = intent({ type: 'file', files: [{ path: 'file:///cache/invite.ics', mimeType: 'text/calendar', fileName: 'invite.ics' }] });

  it.each(ALL_MODULE_IDS)('with %s off', (off) => {
    const enabled = new Set<string>(ALL_MODULE_IDS.filter((m) => m !== off));
    const feature = featuresFor(enabled);

    expect(resolveWith(url, feature).kind).toBe(off === 'search' ? 'unavailable' : 'weburl');
    expect(resolveWith(intent({ type: 'text', text: '2 bed flat' }), feature).kind).toBe(off === 'search' ? 'unavailable' : 'text');
    expect(resolveWith(ics, feature).kind).toBe(off === 'search' ? 'unavailable' : 'ics');
    // Several files are saved as documents.
    expect(resolveWith(twoPhotos, feature).kind).toBe(off === 'documents' ? 'unavailable' : 'media');
    // One photo can still start a listing when Documents is off.
    expect(resolveWith(onePhoto, feature)).toEqual(off === 'documents' ? { kind: 'listing', file: photo } : { kind: 'media', files: [photo] });
  });

  it('never saves a shared photo into a switched-off Documents', () => {
    const feature = featuresFor(new Set(['costs', 'groceries']));
    expect(resolveWith(onePhoto, feature)).toEqual({ kind: 'unavailable' });
    expect(resolveWith(twoPhotos, feature)).toEqual({ kind: 'unavailable' });
  });

  it('still ignores an unsupported share as none, whatever is switched off', () => {
    expect(resolveWith(intent({ type: 'text', webUrl: null }), featuresFor(new Set()))).toEqual({ kind: 'none' });
  });
});
