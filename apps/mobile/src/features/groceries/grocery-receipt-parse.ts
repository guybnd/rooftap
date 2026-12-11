// HOUP-226: native call to POST /api/parse-receipt (apps/web/src/app/api/
// parse-receipt/route.ts), mirroring apps/web/src/lib/grocery-receipt-parse.ts.
// Signed through the phone's API client (lib/api-client.ts); the route's
// getSessionUser() accepts the Bearer token as a fallback to the cookie
// path (HOUP-216).
import { reportError } from '@homeup/core';
import type { ParsedReceipt } from '@homeup/core';
import { AI_TIMEOUT_MS, api } from '@/lib/api-client';


/** Parse a receipt image/PDF (as a base64 data URL) via the server OCR endpoint. */
export async function parseReceiptFile(dataUrl: string, mimeType: string | null): Promise<ParsedReceipt | null> {
  try {
    const body = mimeType === 'application/pdf' ? { pdf: dataUrl } : { images: [dataUrl] };
    const res = await api.fetch(
      '/api/parse-receipt',
      { method: 'POST', body: JSON.stringify(body) },
      { timeoutMs: AI_TIMEOUT_MS },
    );
    if (!res.ok) {
      reportError('parse-receipt failed:', res.status);
      return null;
    }
    return (await res.json()) as ParsedReceipt;
  } catch (err) {
    reportError('parseReceiptFile failed:', err);
    return null;
  }
}
