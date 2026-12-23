import { cleanCrashReport } from "@homeup/core";
import { feedbackGithub } from "@/lib/feedback";
import { receiveCrash } from "@/lib/crash-reports";
import { errorText, publicRoute, refuse } from "@/lib/api-route";

// Crash reports that self-hosted servers pass on to the Rooftap team, when
// their operator chose to share them (apps/web/src/lib/crash-reports.ts).
// Only the hosted server takes them: elsewhere this route answers 404.
//
// Self-hosted servers have no account here, so the route is open and kept
// narrow instead: the report is rebuilt and scrubbed from its fixed fields,
// the sending server's address is never stored, repeats only count up, and
// daily caps bound how many reports and new issues all servers together add.

export const POST = publicRoute({ onError: (err) => refuse(500, errorText(err, "Could not save the report")) }, async ({ admin, json }) => {
  if (!feedbackGithub()) return refuse(404, "Not found");
  const body = await json();
  const report = cleanCrashReport(body.report);
  if (!report) return refuse(400, "Send a crash report");
  const server = typeof body.server === "string" ? body.server.replace(/[^\w.-]/g, "").slice(0, 40) || null : null;
  return receiveCrash(admin, report, { upstream: server });
});
