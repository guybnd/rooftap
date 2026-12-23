import { reportError } from "@homeup/core";
import { NextResponse } from "next/server";
import { demoConfig, resetDemoHousehold } from "@/lib/demo-account/reset";
import { cronRoute, refuse } from "@/lib/api-route";

// Puts the demo household back to a fresh, current week (lib/demo-account).
// Vercel Cron calls this every night in Australia (apps/web/vercel.json) with
// `Authorization: Bearer $CRON_SECRET`; the same request resets it by hand.
// Off (404) unless DEMO_ACCOUNT_EMAIL and DEMO_ACCOUNT_PASSWORD are set, so
// a self-hosted server has no demo household.
export const maxDuration = 60;

export const GET = cronRoute({}, async ({ admin }) => {
  const config = demoConfig();
  if (!config) return refuse(404, "No demo account on this server");
  const report = await resetDemoHousehold(admin, config);
  if (!report.ok) reportError("[demo-reset]", report.errors);
  return NextResponse.json(report, { status: report.ok ? 200 : 500 });
});
