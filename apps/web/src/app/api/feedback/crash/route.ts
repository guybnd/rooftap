import { cleanCrashReport } from "@homeup/core";
import { receiveCrash } from "@/lib/crash-reports";
import { errorText, refuse, sessionRoute } from "@/lib/api-route";

// A crash report from this server's own apps, sent on its own by the error
// screen (core crash-report.ts). The report is rebuilt and scrubbed again
// here, so only its fixed fields are kept. Signed-in people only, so each
// person's daily share can be counted.

export const POST = sessionRoute({ onError: (err) => refuse(500, errorText(err, "Could not save the report")) }, async ({ userId, admin, jsonOrNull }) => {
  const report = cleanCrashReport(await jsonOrNull());
  if (!report) return refuse(400, "Send a crash report");
  return receiveCrash(admin, report, { userId });
});
