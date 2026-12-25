import { afterEach, describe, expect, it, vi } from 'vitest';
import { configureDocumentStorage } from '../modules/documents/document-storage';
import { setErrorSink } from '../report';
import { gateAvailable, gateFileUrl, gateFileUrls, gatePreviewUrl, gateRemoveFile, gateUpload, putToUploadLink, removeStoredFile, UPLOAD_FAILED_ERROR } from './file-gate-client';

// The apps' side of the file gate (HOUP-849): what each answer of
// POST /api/storage means, and when the apps fall back to Supabase Storage
// (undefined) instead of treating a file as gone or refused.

const fail = (status: number, reply?: unknown) => Object.assign(new Error(`HTTP ${status}`), { status, reply });

function server(answer: (body: Record<string, unknown>) => unknown, putStatus = 200) {
  const postJson = vi.fn(async (_path: string, body: unknown) => answer(body as Record<string, unknown>));
  const putFile = vi.fn(async () => putStatus);
  configureDocumentStorage({ postJson, putFile });
  return { postJson, putFile };
}

afterEach(() => {
  configureDocumentStorage(null);
  setErrorSink(null);
});

describe('file gate client', () => {
  it('is not asked when no server is registered', async () => {
    expect(gateAvailable()).toBe(false);
    expect(await gateFileUrl('documents', 'g/d/f.pdf')).toBeUndefined();
    expect(await gateUpload('document', { groupId: 'g', itemId: 'd', filename: 'f.pdf', mimeType: 'application/pdf', sizeBytes: 1 })).toBeUndefined();
    expect(await putToUploadLink('https://put', {}, { body: 'x' })).toBe(false);
  });

  it("asks for a PDF's picture, and has none on an older server, offline or when refused", async () => {
    const { postJson } = server(() => ({ url: 'https://gate/picture' }));
    expect(await gatePreviewUrl('documents', 'g/d/f.pdf')).toBe('https://gate/picture');
    expect(postJson).toHaveBeenCalledWith('/api/storage/preview', { bucket: 'documents', path: 'g/d/f.pdf' });
    for (const error of [fail(404), fail(404, { gate: true }), new Error('offline')]) {
      server(() => { throw error; });
      expect(await gatePreviewUrl('documents', 'g/d/f.pdf')).toBeNull();
    }
  });

  it('reads a link, a 404 as "not for you", and a server from before the gate as "ask Supabase"', async () => {
    server(() => ({ url: 'https://gate/get' }));
    expect(await gateFileUrl('documents', 'p')).toBe('https://gate/get');
    server(() => { throw fail(404, { error: 'Not found', gate: true }); });
    expect(await gateFileUrl('documents', 'p')).toBeNull();
    // A server with no /api/storage route: its 404 is not the gate's.
    server(() => { throw fail(404); });
    expect(await gateFileUrl('documents', 'p')).toBeUndefined();
    expect(await gateRemoveFile('documents', 'p')).toBeUndefined();
    server(() => ({ provider: 'supabase' }));
    expect(await gateFileUrl('documents', 'p')).toBeUndefined();
    server(() => { throw fail(500); });
    expect(await gateFileUrl('documents', 'p')).toBeUndefined();
  });

  it('asks for many links in chunks of 200, once per path', async () => {
    const { postJson } = server((body) => ({ urls: Object.fromEntries((body.paths as string[]).map((p) => [p, `u/${p}`])) }));
    const paths = Array.from({ length: 250 }, (_, i) => `p${i}`);
    const urls = await gateFileUrls('apartment-photos', [...paths, 'p0']);
    expect(urls?.size).toBe(250);
    expect(postJson).toHaveBeenCalledTimes(2);
  });

  it('deletes: true when done, false when refused', async () => {
    server(() => ({ ok: true }));
    expect(await gateRemoveFile('documents', 'p')).toBe(true);
    server(() => { throw fail(404, { error: 'Not found', gate: true }); });
    expect(await gateRemoveFile('documents', 'p')).toBe(false);
  });

  it('says so when the file of a deleted row was refused, instead of leaving it there without a word', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    server(() => { throw fail(404, { error: 'Not found', gate: true }); });
    expect(await removeStoredFile({} as never, 'documents', 'p')).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('uploads to the link the gate names and keeps its path', async () => {
    const { putFile } = server(() => ({ path: 'g/d/x-f.pdf', url: 'https://put', headers: { 'Content-Type': 'application/pdf' } }));
    const body = new Uint8Array(1);
    expect(await gateUpload('document', { groupId: 'g', itemId: 'd', filename: 'f.pdf', mimeType: 'application/pdf', sizeBytes: 1, body })).toEqual({ path: 'g/d/x-f.pdf' });
    expect(putFile).toHaveBeenCalledWith('https://put', { 'Content-Type': 'application/pdf' }, { body, uri: undefined });
  });

  it('shows a refusal only when the gate marks it, and falls back on any other 400', async () => {
    server(() => { throw fail(400, { error: 'Over your plan', refused: true }); });
    expect(await gateUpload('recipe-photo', { groupId: 'g', itemId: 'r', filename: 'x.jpg', mimeType: 'image/jpeg', sizeBytes: 1 })).toEqual({ error: 'Over your plan' });
    server(() => { throw fail(400, { error: 'Bucket?' }); });
    expect(await gateUpload('recipe-photo', { groupId: 'g', itemId: 'r', filename: 'x.jpg', mimeType: 'image/jpeg', sizeBytes: 1 })).toBeUndefined();
  });

  it('throws when the upload itself fails', async () => {
    server(() => ({ path: 'p', url: 'https://put' }), 403);
    await expect(gateUpload('home-photo', { groupId: 'g', itemId: 'h', filename: 'x.jpg', mimeType: 'image/jpeg', sizeBytes: 1 })).rejects.toThrow();
    await expect(putToUploadLink('https://put', {}, { body: 'x' })).rejects.toThrow();
  });

  // HOUP-1051: a browser that blocks the PUT (the store's CORS rules) only
  // says "Failed to fetch". The person gets one clear message; we get a report.
  it('turns an upload that never reached the store into a clear message, and reports it', async () => {
    const reports: string[] = [];
    setErrorSink((where) => reports.push(where));
    const { putFile } = server(() => ({ path: 'p', url: 'https://put' }));
    putFile.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(gateUpload('document', { groupId: 'g', itemId: 'd', filename: 'f.pdf', mimeType: 'application/pdf', sizeBytes: 1 })).rejects.toThrow(UPLOAD_FAILED_ERROR);
    await expect(putToUploadLink('https://put', {}, { body: 'x' })).rejects.toThrow(UPLOAD_FAILED_ERROR);
    expect(reports).toHaveLength(2);
    // The phone's uploader throws plain errors, offline or not: same words.
    putFile.mockRejectedValue(new Error('file not found'));
    await expect(putToUploadLink('https://put', {}, { uri: 'file:///gone' })).rejects.toThrow(UPLOAD_FAILED_ERROR);
  });
});

