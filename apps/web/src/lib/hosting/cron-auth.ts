import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { appEnv } from "@/lib/env";

// The one check for scheduled-job routes (HOUP-860, gateway audit). The
// hosted server's scheduler (Vercel Cron, apps/web/vercel.json) and a
// self-hosted crontab both send `Authorization: Bearer $CRON_SECRET`.
// api-route-guards.test.ts fails a `cron` route that doesn't call this.

function sameSecret(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length > 0 && x.length === y.length && timingSafeEqual(x, y);
}

/** A 401 response when the request lacks the cron secret (or none is set), otherwise null. */
export function requireCronAuth(request: Request): NextResponse | null {
  const secret = appEnv.CRON_SECRET;
  if (secret && sameSecret(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) return null;
  return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}
