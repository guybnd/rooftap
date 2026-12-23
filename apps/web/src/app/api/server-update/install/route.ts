import { NextResponse } from "next/server";
import { currentUpdaterStatus, updaterRequestStuck } from "@homeup/core";
import { isServerAdmin } from "@/lib/admin-auth";
import { serverUpdate } from "@/lib/server-update";
import { readServerUpdater, requestServerUpdate } from "@/lib/server-updater";
import { refuse, sessionRoute } from "@/lib/api-route";

// The Update button (core server-updater.ts): asks the updater on the host
// to install the newest release. The app never runs the update itself. It
// leaves the version number in the updater's inbox, and the updater checks
// it again against the release list before it changes anything.

export const POST = sessionRoute({}, async ({ user, jsonOrNull }) => {
  if (!(await isServerAdmin(user))) return refuse(403, "Only the people who run this server can update it.");

  const body = await jsonOrNull<{ version?: unknown }>();
  const version = typeof body?.version === "string" ? body.version : "";

  const updater = await readServerUpdater();
  if (!updater?.installed) {
    return refuse(409, "One-click updates are off on this server.");
  }
  if ((updater.pending && !updaterRequestStuck(updater)) || currentUpdaterStatus(updater.status)?.state === "running") {
    return refuse(409, "An update is already running.");
  }
  const update = await serverUpdate();
  if (!update || update.latest !== version) {
    return refuse(409, "That is not the newest release for this server.");
  }
  if (!(await requestServerUpdate(version))) {
    return refuse(409, "An update is already running.");
  }
  return NextResponse.json({ updater: await readServerUpdater() }, { status: 202 });
});
