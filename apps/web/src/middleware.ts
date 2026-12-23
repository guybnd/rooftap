import { authGateway } from "@homeup/core/src/auth/gateway";
import { createMiddlewareClient } from "@/lib/supabase/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { isLandingPageEnabled } from "@/lib/landing";
import { isPublicPage } from "@/lib/public-pages";

export async function middleware(request: NextRequest) {
  const { supabase, response } = createMiddlewareClient(request);

  const isPublicRoute =
    isPublicPage(request.nextUrl.pathname) ||
    request.nextUrl.pathname.startsWith("/logout") ||
    // Making the account an invite link asks for.
    request.nextUrl.pathname.startsWith("/api/invite/account") ||
    request.nextUrl.pathname.startsWith("/api/auth/bypass") ||
    request.nextUrl.pathname.startsWith("/api/setup/status") ||
    request.nextUrl.pathname.startsWith("/api/setup/first-user") ||
    request.nextUrl.pathname.startsWith("/api/mcp") ||
    // HOUP-446: Telegram posts bot updates with its secret header, no session.
    request.nextUrl.pathname.startsWith("/api/assistant/telegram/webhook") ||
    // Up Bank posts transaction events signed with the connection's secret, no session.
    request.nextUrl.pathname.startsWith("/api/up-bank/webhook/") ||
    // MCP sign-in (lib/mcp-oauth.ts): discovery, app registration and token
    // exchange are called by the connecting app, never with a session.
    request.nextUrl.pathname.startsWith("/.well-known/oauth-") ||
    request.nextUrl.pathname.startsWith("/.well-known/openid-configuration") ||
    request.nextUrl.pathname.startsWith("/api/oauth/register") ||
    request.nextUrl.pathname.startsWith("/api/oauth/token") ||
    // HOUP-69: the native app's server picker calls this before it has any
    // session — must stay unauthenticated.
    request.nextUrl.pathname.startsWith("/api/public-config");

  // The public landing page (lib/landing.ts says where it is on).
  const landing = isLandingPageEnabled();
  if (isPublicRoute || (landing && request.nextUrl.pathname === "/landing")) {
    return response();
  }

  // HOUP-154 fix: native clients authenticate API calls with a Bearer token,
  // not cookies. Redirecting their POSTs to /login turns into a 405 (the 307
  // preserves the method against a GET-only page). Let them through — every
  // /api route validates the token itself via getSessionUser()'s Bearer branch
  // and returns a proper 401 when it's missing/invalid.
  if (
    request.nextUrl.pathname.startsWith("/api/") &&
    request.headers.get("authorization")?.startsWith("Bearer ")
  ) {
    return response();
  }

  const {
    data: { session },
  } = await authGateway.getSession(supabase);

  if (!session) {
    // Signed-out visitors to `/` see the landing page, with `/` kept in the address bar.
    if (landing && request.nextUrl.pathname === "/") {
      const url = request.nextUrl.clone();
      url.pathname = "/landing";
      return NextResponse.rewrite(url);
    }
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    // MCP sign-in consent comes back to itself after login.
    if (request.nextUrl.pathname.startsWith("/oauth/")) {
      url.search = "";
      url.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
    }
    return NextResponse.redirect(url);
  }

  return response();
}

// Every file in public/ is served as it is, also to visitors with no session: the
// site's own pictures and link previews. public-files.test.ts checks the list.
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|icon-192.png|icon-512.png|apple-touch-icon.png|manifest.json|sw.js|swe-worker|landing/|icons/).*)",
  ],
};
