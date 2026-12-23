import { cronRoute } from "@/lib/api-route";
import { cleanUpUploads } from "@/lib/uploads/pending-uploads";

// HOUP-1104: removes files that connected apps started to send by link and
// never finished, a day after they started. The server's scheduler calls it
// daily (apps/web/vercel.json; .docs/self-hosting.md for a self-hosted one).
export const maxDuration = 60;

export const GET = cronRoute({}, async ({ admin }) => cleanUpUploads(admin));
