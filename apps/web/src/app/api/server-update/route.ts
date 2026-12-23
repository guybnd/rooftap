import { NextResponse } from "next/server";
import { isServerAdmin } from "@/lib/admin-auth";
import { serverUpdate } from "@/lib/server-update";
import { readServerUpdater } from "@/lib/server-updater";
import { sessionRoute } from "@/lib/api-route";

// Whether a newer Rooftap release is out for this server (core
// app-release.ts), and how a one-click update is going (core
// server-updater.ts). Only the people who can upgrade the server hear it:
// its operators (SERVER_OPERATOR_EMAILS), or, on a server that names none,
// the household owners. Everyone else gets { update: null, updater: null }
// and the server asks GitHub nothing on their behalf.

export const GET = sessionRoute({}, async ({ user }) => {
  if (!(await isServerAdmin(user))) return { update: null, updater: null };

  const [update, updater] = await Promise.all([serverUpdate(), readServerUpdater()]);
  // No caching: an open panel asks every few seconds while an update runs.
  return NextResponse.json({ update, updater }, { headers: { "Cache-Control": "private, no-store" } });
});
