import { appEnv } from "@/lib/env";
import { parseModuleList } from "@homeup/core";
import { runMoneySummaries } from "@/lib/money-summaries";
import { cronRoute } from "@/lib/api-route";

// The weekly money digest, kept for self-hosted servers whose cron still
// calls it on Sunday (.docs/self-hosting.md). It posts the weekly note
// whatever the day; /api/money/summaries, called daily, now does this and the
// monthly recap. The two can't double up: a weekly note posts once in five days.
export const maxDuration = 60;

export const GET = cronRoute({}, async ({ admin }) => {
  return runMoneySummaries(admin, {
    available: parseModuleList(appEnv.HOMEUP_MODULES),
    kinds: ["weekly"],
    anyDay: true,
  });
});
