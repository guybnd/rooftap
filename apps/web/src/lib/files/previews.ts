import { reportError } from "@homeup/core";
import type { GateStores } from "./store";

// Pictures of a file's first page (HOUP-1210). Each sits in an area of its
// own, under the key of the file it shows, so it needs no row: whoever may
// open the file may see its picture (gate.ts preview), and it goes when the
// file goes (removeFiles). The area is a bucket no app can reach directly
// (20261225090000_file_previews.sql). New ones go to the primary store; the
// fallback can hold some from before the server had another primary.

export const PREVIEWS_AREA = "file-previews";
export const PREVIEW_TYPE = "image/webp";

/** The areas whose files can be PDFs. */
export const PDF_AREAS = ["documents", "cost-documents"];

/** A file bigger than this gets no picture: the server would have to hold all of it. */
export const PREVIEW_MAX_BYTES = 30 * 1024 * 1024;

/** Kept in a picture's place for a file that can't be drawn, so it is not tried again on every open. */
export const NO_PREVIEW = new Uint8Array(1);

/** Where a file's picture is kept, or null for a file that gets none. */
export function previewKey(key: string): string | null {
  return PDF_AREAS.some((area) => key.startsWith(`${area}/`)) && /\.pdf$/i.test(key) ? `${PREVIEWS_AREA}/${key}.webp` : null;
}

/** The key of the file a picture shows. */
function shownBy(picture: string): string {
  return picture.slice(PREVIEWS_AREA.length + 1, -".webp".length);
}

/**
 * Deletes files from every store, then their pictures. The one way a file is
 * deleted (previews.test.ts). The files go first: a picture being drawn right
 * now looks for its file again once it is saved (gate.ts preview), so either
 * that look or this delete finds it. A picture that can't be deleted is
 * reported and left for the daily sweep: with the file's row gone, nobody can
 * open it.
 */
export async function removeFiles(stores: GateStores, keys: readonly string[]): Promise<void> {
  if (!keys.length) return;
  // Each store on its own, so one that fails doesn't keep the other's copy.
  const results = await Promise.allSettled([stores.primary, stores.fallback].map((store) => store?.remove(keys)));
  for (const picture of keys.map(previewKey)) {
    if (!picture) continue;
    for (const store of [stores.primary, stores.fallback]) {
      await store?.remove([picture]).catch((e) => reportError("[files] could not remove a file's picture:", e));
    }
  }
  const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
  if (failed) throw failed.reason;
}

const SWEEP_AT_ONCE = 8;
const SWEEP_MS = 15_000;

/**
 * Deletes pictures whose file is gone, and answers how many. An app that
 * can't reach the gate deletes a file from Supabase Storage itself, which
 * leaves its picture behind. It stops after a while and starts at a random
 * picture, so every one gets its turn over the days.
 */
export async function sweepPreviews(stores: GateStores): Promise<number> {
  const stopAt = Date.now() + SWEEP_MS;
  const all = [stores.primary, ...(stores.fallback ? [stores.fallback] : [])];
  let gone = 0;
  for (const store of all) {
    try {
      const pictures = (await store.list(`${PREVIEWS_AREA}/`)).map((o) => o.key);
      const from = Math.floor(Math.random() * pictures.length);
      const queue = [...pictures.slice(from), ...pictures.slice(0, from)];
      const worker = async () => {
        for (let picture = queue.shift(); picture && Date.now() < stopAt; picture = queue.shift()) {
          const file = shownBy(picture);
          if ((await Promise.all(all.map((s) => s.exists(file)))).some(Boolean)) continue;
          await store.remove([picture]);
          gone++;
        }
      };
      await Promise.all(Array.from({ length: SWEEP_AT_ONCE }, worker));
    } catch (e) {
      // The next day's sweep tries again.
      reportError("[files] could not sweep the pictures:", e);
    }
  }
  return gone;
}
