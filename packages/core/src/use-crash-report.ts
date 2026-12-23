'use client';

// The "This screen tripped" page's crash report, on the web and the phone:
// sent once when the page shows, or by hand when this device's reports are off.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { buildCrashReport, crashReceiptNote, crashReportLines, type CrashContext } from './crash-report';
import { reportCrash, type CrashOutcome, type CrashSender } from './crash-report-device';

export interface CrashReporter {
  context: () => CrashContext;
  send: CrashSender;
  /** Keep a report that can't be sent for the next launch (the phone; the web page comes from the server it reports to). */
  keepOffline?: boolean;
  /** "in this browser" or "on this phone", for the lines that say reports are off. */
  where: string;
}

/** Pass a `reporter` made outside the component: a new one would build and send the report again. */
export function useCrashReport(error: unknown, reporter: CrashReporter) {
  const { context, send, keepOffline, where } = reporter;
  const report = useMemo(() => buildCrashReport(error, context()), [error, context]);
  const [outcome, setOutcome] = useState<CrashOutcome | null>(null);

  useEffect(() => {
    let live = true;
    void reportCrash(report, send, { keepOffline })
      .catch((): CrashOutcome => 'skipped')
      .then((result) => live && setOutcome(result));
    return () => {
      live = false;
    };
  }, [report, send, keepOffline]);

  const sendByHand = useCallback(() => {
    setOutcome('skipped');
    void reportCrash(report, send, { byHand: true })
      .catch((): CrashOutcome => 'skipped')
      .then(setOutcome);
  }, [report, send]);

  const off = outcome === 'off';
  const receipt = outcome === 'known' || (outcome && typeof outcome === 'object') ? outcome : null;
  return {
    lines: crashReportLines(report),
    status: crashReceiptNote(receipt) ?? (outcome === null ? 'Sending a report' : off ? `Reports are off ${where}` : 'See what the report holds'),
    detailsNote: off
      ? `Crash reports are off ${where}. Only what you see above is sent.`
      : 'This is everything the report holds. Turn reports off in Settings > About & updates.',
    /** Set only when reports are off: the button that sends this one anyway. */
    sendByHand: off ? sendByHand : null,
  };
}
