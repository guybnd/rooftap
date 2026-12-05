import { timeAgo } from '../../relative-time';
import { dialog } from '../../dialog-store';

// Feedback people send to the Rooftap team through the Assistant, and crash
// reports from the error screen (core crash-report.ts). The server keeps both
// in the operator's inbox (apps/web/src/lib/feedback.ts); both apps' Feedback
// panels show it.

/** The Assistant's tool that sends feedback; it always asks the person first. */
export const SEND_FEEDBACK_TOOL = 'send_feedback';

/** The longest feedback message the server keeps, in characters. */
export const FEEDBACK_MAX = 2000;

/** Where a reported Assistant reply lands in app_feedback.source. */
export const REPORT_REPLY_SOURCE = 'assistant-report';

/** The words of the report dialog, the same on both apps. */
export const REPORT_REPLY_COPY = {
  action: 'Report',
  title: 'Report this reply',
  message: 'Say what was wrong with it, if you like. The reply goes to the people who run this server.',
  placeholder: 'What was wrong (optional)',
  confirmLabel: 'Report',
  sent: 'Reported. Thanks for telling us.',
  failed: "Couldn't send the report. Try again.",
  oldServer: "This server can't take reports yet. Ask its owner to update it.",
} as const;

/**
 * Reports an Assistant reply (Google Play's rule for AI answers): asks for an
 * optional reason in the themed prompt, then sends it. Resolves what the app
 * shows next; 'cancelled' shows nothing.
 */
export async function reportAssistantReply(
  messageId: string,
  deps: {
    prompt: (opts: { title: string; message: string; placeholder: string; confirmLabel: string }) => Promise<string | null>;
    report: (messageId: string, reason: string) => Promise<unknown>;
  }
): Promise<'sent' | 'cancelled' | 'failed' | 'old-server'> {
  const reason = await deps.prompt({
    title: REPORT_REPLY_COPY.title,
    message: REPORT_REPLY_COPY.message,
    placeholder: REPORT_REPLY_COPY.placeholder,
    confirmLabel: REPORT_REPLY_COPY.confirmLabel,
  });
  if (reason === null) return 'cancelled';
  try {
    await deps.report(messageId, reason.trim().slice(0, 500));
    return 'sent';
  } catch (err) {
    // A server from before reports has no such route.
    return (err as { status?: number })?.status === 404 ? 'old-server' : 'failed';
  }
}

/** Both apps' Report tap: the dialog, the send, then a toast with the outcome. */
export async function reportReplyAndTell(
  messageId: string,
  report: (messageId: string, reason: string) => Promise<unknown>,
  toast: { success: (text: string) => unknown; error: (text: string) => unknown }
): Promise<void> {
  const outcome = await reportAssistantReply(messageId, { prompt: (opts) => dialog.prompt(opts), report });
  const shown = reportReplyToast(outcome);
  if (shown) (shown.ok ? toast.success : toast.error)(shown.text);
}

/** The toast text for a report's outcome; null for a cancelled one. */
export function reportReplyToast(outcome: 'sent' | 'cancelled' | 'failed' | 'old-server'): { ok: boolean; text: string } | null {
  if (outcome === 'cancelled') return null;
  if (outcome === 'sent') return { ok: true, text: REPORT_REPLY_COPY.sent };
  return { ok: false, text: outcome === 'old-server' ? REPORT_REPLY_COPY.oldServer : REPORT_REPLY_COPY.failed };
}

/** One piece of feedback as the operator's inbox shows it. */
export interface FeedbackItem {
  id: string;
  message: string;
  /** The sender's first name; null once their account is gone. */
  from: string | null;
  serverVersion: string | null;
  /** The GitHub issue it opened, on a server set up for that. */
  issueUrl: string | null;
  /** Where it came from: the Assistant, or a crash report from the error screen. */
  kind: 'feedback' | 'crash';
  /** How many times a crash was reported; 1 for feedback. */
  seen: number;
  done: boolean;
  createdAt: string;
}

/** The operator's inbox (GET /api/admin/feedback). */
export interface FeedbackInbox {
  items: FeedbackItem[];
  /** Whether new feedback also opens a GitHub issue on this server. */
  github: boolean;
  /**
   * Whether this server passes crash reports on to the Rooftap team: always on
   * the hosted server ('hosted'), the operator's choice elsewhere ('ask' until
   * they make one). `crashSharingFixed` means the server's env decides it.
   * Absent on a server from before crash reports.
   */
  crashSharing?: CrashSharing;
  crashSharingFixed?: boolean;
}

export type CrashSharing = 'hosted' | 'share' | 'off' | 'ask';

/** The Feedback panel's description, for what this server does with what it gets. */
export function feedbackInboxDescription(inbox: Pick<FeedbackInbox, 'github'>): string {
  return inbox.github
    ? 'What people sent through the Assistant, and crash reports from the app, from every household on this server. Each one also opened a GitHub issue.'
    : 'What people sent through the Assistant, and crash reports from the app, from every household on this server.';
}

/** A row's small print: who or what sent it, how often a crash came in, and when. */
export function feedbackItemMeta(item: FeedbackItem): string {
  const who =
    item.kind === 'crash'
      ? `Crash report${item.seen > 1 ? `, seen ${item.seen} times` : ''}`
      : (item.from ?? 'A deleted account');
  return [who, timeAgo(item.createdAt)].filter(Boolean).join(' · ');
}

/** The one-time question a self-hosted operator answers about crash reports. */
export const CRASH_SHARE_QUESTION = {
  title: 'Share crash reports with the Rooftap team?',
  body: "When a screen doesn't load, the app reports the error to this server. Sharing passes those reports on, without names, households or items. You can change this later.",
  share: 'Share',
  keep: 'Keep here',
} as const;

/** Whether an operator still gets a "Report upstream" link on a crash row. */
export function offersUpstreamReport(inbox: Pick<FeedbackInbox, 'crashSharing'>, item: FeedbackItem): boolean {
  return item.kind === 'crash' && (inbox.crashSharing === 'off' || inbox.crashSharing === 'ask');
}
