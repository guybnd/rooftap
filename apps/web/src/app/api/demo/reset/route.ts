import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { demoConfig, resetDemoHousehold } from "@/lib/demo-account/reset";

// Puts the demo household back to a fresh, current week (lib/demo-account).
// Vercel Cron calls this every night in Australia (apps/web/vercel.json) with
// `Authorization: Bearer $CRON_SECRET`; the same request resets it by hand.
// Off (404) unless DEMO_ACCOUNT_EMAIL and DEMO_ACCOUNT_PASSWORD are set, so
// a self-hosted server has no demo household.
export const maxDuration = 60;

function sameSecret(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length > 0 && x.length === y.length && timingSafeEqual(x, y);
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !sameSecret(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const config = demoConfig();
  if (!config) return NextResponse.json({ error: "No demo account on this server" }, { status: 404 });
  const report = await resetDemoHousehold(createAdminClient(), config);
  if (!report.ok) console.error("[demo-reset]", report.errors);
  return NextResponse.json(report, { status: report.ok ? 200 : 500 });
}
