import type { FeedbackInbox } from "@homeup/core";
import { feedbackGithub, listFeedback, setFeedbackDone } from "@/lib/feedback";
import { crashSharing, setCrashSharing } from "@/lib/crash-reports";
import { errorText, operatorRoute, refuse } from "@/lib/api-route";

// Settings > Integrations & keys > Feedback: what people sent the Rooftap
// team through the Assistant, and crash reports from the error screen, from
// every household on this server. Operators only, like the other server-wide
// panels. It also carries the operator's choice to share crash reports with
// the Rooftap team (lib/crash-reports.ts).

async function inbox(admin: Parameters<typeof listFeedback>[0]): Promise<FeedbackInbox> {
  const [items, crash] = await Promise.all([listFeedback(admin), crashSharing()]);
  return { items, github: !!feedbackGithub(), crashSharing: crash.sharing, crashSharingFixed: crash.fixed };
}

export const GET = operatorRoute({ onError: (err) => refuse(500, errorText(err, "Could not load feedback")) }, async ({ admin }) => {
  return await inbox(admin);
});

/**
 * `{ id, done }`: mark one dealt with or back to new. `{ crashSharing }`:
 * "share" or "off". Answers the inbox.
 */
export const PATCH = operatorRoute({ onError: (err) => refuse(500, errorText(err, "Could not save that")) }, async ({ admin, jsonOrNull }) => {
  const body = await jsonOrNull<{ id?: unknown; done?: unknown; crashSharing?: unknown }>();
  if (body && (body.crashSharing === "share" || body.crashSharing === "off")) {
    if ((await crashSharing()).fixed) {
      return refuse(409, "This server's settings decide where crash reports go");
    }
    try {
      await setCrashSharing(admin, body.crashSharing);
      return await inbox(admin);
    } catch (e) {
      return refuse(500, e instanceof Error ? e.message : "Could not save that");
    }
  }
  if (!body || typeof body.id !== "string" || typeof body.done !== "boolean") {
    return refuse(400, "Send id and done");
  }
  await setFeedbackDone(admin, body.id, body.done);
  return await inbox(admin);
});
