// HOUP-78: native calls to POST /api/parse-listing (the AI listing-parse
// backend at apps/web/src/app/api/parse-listing/route.ts — untouched here).
// Signed through the phone's API client (lib/api-client.ts): native has no
// cookie jar for the web origin, and the route's session lookup accepts the
// Bearer token as a fallback to the cookie path.
import { api } from '@/lib/api-client';
import { AI_TIMEOUT_MS } from '@homeup/core';


// Mirrors apps/web/src/lib/ai/parser.ts's ParsedListing/ParsedAgent — that
// file lives in apps/web (imports Node-only provider SDKs), so the shape is
// duplicated here rather than imported.
export interface ParsedListingAgent {
  name: string;
  phone?: string;
}

export interface ParsedListing {
  address?: string;
  suburb?: string;
  rent_per_week?: number;
  bedrooms?: number;
  bathrooms?: number;
  parking?: boolean;
  notes?: string;
  image_urls?: string[];
  agent_name?: string;
  agent_phone?: string;
  agents?: ParsedListingAgent[];
}

export interface ParseListingInput {
  url?: string;
  text?: string;
  /** base64 data-URLs, e.g. from expo-image-picker assets. */
  images?: string[];
}

export async function parseListing(input: ParseListingInput): Promise<ParsedListing> {
  const res = await api.fetch(
    '/api/parse-listing',
    { method: 'POST', body: JSON.stringify(input) },
    { timeoutMs: AI_TIMEOUT_MS },
  );

  if (!res.ok) {
    const raw = await res.text();
    let message = 'Failed to parse listing';
    try {
      message = JSON.parse(raw).error || message;
    } catch {
      message = raw || message;
    }
    throw new Error(message);
  }

  return res.json();
}
