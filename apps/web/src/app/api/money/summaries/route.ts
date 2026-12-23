import { appEnv } from "@/lib/env";
import { parseModuleList } from "@homeup/core";
import { runMoneySummaries } from "@/lib/money-summaries";
import { cronRoute } from "@/lib/api-route";

// Money summaries from the Assistant: Vercel Cron calls this every morning in
// Australia (apps/web/vercel.json) with `Authorization: Bearer $CRON_SECRET`;
// a self-hosted server schedules the same request itself
// (.docs/self-hosting.md). It posts each household's weekly note on Sunday
// and its monthly recap on the 1st, by the clock of the person who asked
// (lib/money-summaries.ts). A note posts once per period, so extra runs do nothing.
export const maxDuration = 60;

export const GET = cronRoute({}, async ({ admin }) => {
  return runMoneySummaries(admin, { available: parseModuleList(appEnv.HOMEUP_MODULES) });
});
