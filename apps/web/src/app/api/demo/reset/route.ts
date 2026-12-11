import { reportError } from "@homeup/core";
import { NextResponse } from "next/server";
import { requireCronAuth } from "@/lib/hosting/cron-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { demoConfig, resetDemoHousehold } from "@/lib/demo-account/reset";

// Puts the demo household back to a fresh, current week (lib/demo-account).
// Vercel Cron calls this every night in Australia (apps/web/vercel.json) with
// `Authorization: Bearer $CRON_SECRET`; the same request resets it by hand.
// Off (404) unless DEMO_ACCOUNT_EMAIL and DEMO_ACCOUNT_PASSWORD are set, so
// a self-hosted server has no demo household.
export const maxDuration = 60;

export async function GET(request: Request) {
  const unauthorized = requireCronAuth(request);
  if (unauthorized) return unauthorized;
  const config = demoConfig();
  if (!config) return NextResponse.json({ error: "No demo account on this server" }, { status: 404 });
  const report = await resetDemoHousehold(createAdminClient(), config);
  if (!report.ok) reportError("[demo-reset]", report.errors);
  return NextResponse.json(report, { status: report.ok ? 200 : 500 });
}
