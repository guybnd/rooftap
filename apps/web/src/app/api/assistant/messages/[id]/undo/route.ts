import { NextResponse } from "next/server";
import { assistantErrorResponse, assistantRequest } from "@/lib/assistant/service";
import { undoChange } from "@/lib/assistant/undo-change";

// HOUP-1056: takes back one change a reply made (Undo on the Filed card).
// It works without Plus too: taking back a change never asks the model.
type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  const { id } = await params;
  const body = (await request.json().catch(() => ({}))) as { index?: unknown };
  if (typeof body.index !== "number" || !Number.isInteger(body.index) || body.index < 0 || body.index > 400) {
    return assistantErrorResponse(400, "index is required");
  }
  const ctx = await assistantRequest({ allowNoAccess: true });
  if ("error" in ctx) return ctx.error;
  const out = await undoChange(ctx, id, body.index);
  if (!out.ok) return assistantErrorResponse(out.status, out.error);
  return NextResponse.json({ change: out.change });
}
