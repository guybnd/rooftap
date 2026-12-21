import { reportError } from "@homeup/core";
import { NextResponse } from "next/server";
import { requireCronAuth } from "@/lib/hosting/cron-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { demoConfig, resetHousehold, stressHousehold } from "@/lib/demo-account/reset";

// Puts the stress household back to a fresh, current week: the demo data
// copied about 20 times (lib/demo-account/reset.ts), so speed runs on a
// phone sign in to heavy data without a real account. Vercel Cron calls it
// every night (apps/web/vercel.json) with `Authorization: Bearer
// $CRON_SECRET`; `npm run dev-sign-in -- stress --reset` calls it by hand.
// Off (404) unless the demo account is set up, like api/demo/reset.
export const maxDuration = 300;

export async function GET(request: Request) {
  const unauthorized = requireCronAuth(request);
  if (unauthorized) return unauthorized;
  const config = demoConfig();
  if (!config) return NextResponse.json({ error: "No demo account on this server" }, { status: 404 });
  const report = await resetHousehold(createAdminClient(), config, stressHousehold());
  if (!report.ok) reportError("[stress-reset]", report.errors);
  return NextResponse.json(report, { status: report.ok ? 200 : 500 });
}
