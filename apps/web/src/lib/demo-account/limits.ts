import { NextResponse } from "next/server";
import { isDemoUser } from "./reset";

export const DEMO_REFUSED = "The demo account can't do this.";

/**
 * The answer for a demo visitor who tries to make a key or connect an app or
 * an account, or null for everyone else. The database refuses it too
 * (20261223050000_demo_visitor_limits.sql); this only says it nicely.
 */
export function demoRefusal(userId: string): NextResponse | null {
  return isDemoUser(userId) ? NextResponse.json({ error: DEMO_REFUSED }, { status: 403 }) : null;
}
