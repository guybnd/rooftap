import { reportError } from "@homeup/core";
import { NextResponse } from "next/server";
import { demoConfig, resetHousehold, stressHousehold } from "@/lib/demo-account/reset";
import { cronRoute, refuse } from "@/lib/api-route";

// Puts the stress household back to a fresh, current week: the demo data
// copied about 20 times (lib/demo-account/reset.ts), so speed runs on a
// phone sign in to heavy data without a real account. Vercel Cron calls it
// every night (apps/web/vercel.json) with `Authorization: Bearer
// $CRON_SECRET`; `npm run dev-sign-in -- stress --reset` calls it by hand.
// Off (404) unless the demo account is set up, like api/demo/reset.
export const maxDuration = 300;

export const GET = cronRoute({}, async ({ admin }) => {
  const config = demoConfig();
  if (!config) return refuse(404, "No demo account on this server");
  const report = await resetHousehold(admin, config, stressHousehold());
  if (!report.ok) reportError("[stress-reset]", report.errors);
  return NextResponse.json(report, { status: report.ok ? 200 : 500 });
});
