// Up Bank connector: native calls to /api/up-bank, through core's shared client
// so request shapes match web. Signed through the phone's API client
// (lib/api-client.ts), like features/shopper/shopper-api.ts.
// Web twin: apps/web/src/lib/up-bank-client.ts.
import { DocumentPicker } from '@/lib/device/document-picker';
import { FileSystem } from '@/lib/device/files';
import { createBankImportApi, createUpBankApi, type UpBankCall } from '@homeup/core';
import { api, isNoServerError } from '@/lib/api-client';

/** Reading Up can take a while on the first connect (90 days of transactions). */
const WAIT_MS = 45_000;

const call: UpBankCall = async (path, init) => {
  let res: Response;
  try {
    res = await api.fetch(
      path,
      { method: init?.method ?? 'GET', body: init?.body !== undefined ? JSON.stringify(init.body) : undefined },
      { timeoutMs: WAIT_MS },
    );
  } catch (err) {
    // No server set is its own message; anything else is the network or the wait.
    if (isNoServerError(err)) throw err;
    throw new Error("Couldn't reach Rooftap. Check your connection and try again.");
  }
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
  return body as never;
};

export const upBankApi = createUpBankApi(call);

/** Bank statement import (/api/bank-import), on the same call. */
export const bankImportApi = createBankImportApi(call);

/** Picks a CSV statement and reads its text on the device. Null when the picker was cancelled. */
export async function pickStatementFile(): Promise<{ name: string; text: string } | null> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: ['text/csv', 'text/comma-separated-values', 'text/plain', 'application/vnd.ms-excel', 'application/octet-stream'],
    copyToCacheDirectory: true,
  });
  const asset = picked.canceled ? null : picked.assets?.[0];
  if (!asset) return null;
  return { name: asset.name, text: await FileSystem.readAsStringAsync(asset.uri) };
}
