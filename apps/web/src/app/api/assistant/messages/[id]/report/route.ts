import { NextResponse } from "next/server";
import { assistantErrorResponse, assistantRequest, reportReply } from "@/lib/assistant/service";

// A member reports an Assistant reply (Google Play's rule for AI answers).
// It works without Plus too: a chat that is now read-only can still be reported.
type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  const { id } = await params;
  const body = (await request.json().catch(() => ({}))) as { reason?: unknown };
  if (body.reason !== undefined && typeof body.reason !== "string") return assistantErrorResponse(400, "reason must be text");
  const ctx = await assistantRequest({ allowNoAccess: true });
  if ("error" in ctx) return ctx.error;
  const out = await reportReply(ctx, id, (body.reason as string | undefined) ?? "");
  if (!out.ok) return assistantErrorResponse(out.status, out.error);
  return NextResponse.json({ ok: true });
}
