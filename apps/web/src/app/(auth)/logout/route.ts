import { authGateway } from "@homeup/core";
import { createRouteClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";

export async function POST(request: Request) {
  const supabase = await createRouteClient();

  await authGateway.signOut(supabase);

  const { origin } = new URL(request.url);
  return NextResponse.redirect(new URL("/login", origin), { status: 302 });
}
