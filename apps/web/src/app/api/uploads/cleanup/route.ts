import { cronRoute } from "@/lib/api-route";
import { sweepPreviews } from "@/lib/files/previews";
import { defaultStores } from "@/lib/files/store";
import { cleanUpUploads } from "@/lib/uploads/pending-uploads";

// HOUP-1104: removes files that connected apps started to send by link and
// never finished, a day after they started, and pictures of files that are gone
// (files/previews.ts). The server's scheduler calls it
// daily (apps/web/vercel.json; .docs/self-hosting.md for a self-hosted one).
export const maxDuration = 60;

export const GET = cronRoute({}, async ({ admin }) => {
  const uploads = await cleanUpUploads(admin);
  return { ...uploads, pictures: await sweepPreviews(defaultStores(admin)) };
});
