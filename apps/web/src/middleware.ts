import { authGateway } from "@homeup/core/src/auth/gateway";
import { appEnv } from "@/lib/env";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isLandingPageEnabled } from "@/lib/landing";

export async function middleware(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    appEnv.NEXT_PUBLIC_SUPABASE_URL!,
    appEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const isPublicRoute =
    request.nextUrl.pathname.startsWith("/login") ||
    request.nextUrl.pathname.startsWith("/welcome") ||
    request.nextUrl.pathname.startsWith("/callback") ||
    request.nextUrl.pathname.startsWith("/logout") ||
    request.nextUrl.pathname.startsWith("/privacy") ||
    request.nextUrl.pathname.startsWith("/terms") ||
    // The Play closed test sign-up page that the tester QR code opens.
    request.nextUrl.pathname.startsWith("/testers") ||
    // Account basics: sign up, reset a password, the Play Store's deletion
    // page, and household invite links, which work before an account exists.
    request.nextUrl.pathname.startsWith("/signup") ||
    request.nextUrl.pathname.startsWith("/forgot-password") ||
    request.nextUrl.pathname.startsWith("/reset-password") ||
    request.nextUrl.pathname.startsWith("/delete-account") ||
    request.nextUrl.pathname.startsWith("/join/") ||
    request.nextUrl.pathname.startsWith("/api/invite/account") ||
    request.nextUrl.pathname === "/self-host" ||
    request.nextUrl.pathname === "/tiles" ||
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
    return supabaseResponse;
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
    return supabaseResponse;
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

  return supabaseResponse;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|icon-192.png|icon-512.png|apple-touch-icon.png|manifest.json|sw.js|swe-worker).*)",
  ],
};
