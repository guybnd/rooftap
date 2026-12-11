import { authGateway } from "@homeup/core";
import { appEnv } from "@/lib/env";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

export async function POST(request: Request) {
  const cookieStore = await cookies();
  const supabase = createServerClient(
    appEnv.NEXT_PUBLIC_SUPABASE_URL!,
    appEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        },
      },
    }
  );

  await authGateway.signOut(supabase);

  const { origin } = new URL(request.url);
  return NextResponse.redirect(new URL("/login", origin), { status: 302 });
}
