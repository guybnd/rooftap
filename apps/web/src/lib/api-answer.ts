import { NextResponse } from "next/server";

/** What a refused API request answers: the status and `{ error }`, which both apps show or act on. `extra` adds fields next to it (a `code`). */
export function refuse(status: number, error: string, extra?: Record<string, unknown>): NextResponse {
  return NextResponse.json({ error, ...extra }, { status });
}
