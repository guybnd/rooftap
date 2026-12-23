import { describeProposal, type AssistantScope } from "@homeup/core";

// A turn that stopped part way: what it had already changed stays changed, so
// the person must read that instead of "try again", which would do it twice.
// engine.ts says it when the model fails or time runs out; turn-journal.ts
// when the server itself was cut off.

/** One change a turn asked its tools for; no `ok` yet means nobody knows how it ended. */
export interface TurnCall {
  tool: string;
  module: string;
  args: Record<string, unknown>;
  ok?: boolean;
  /** What the tool answered. */
  result?: string;
}

const WHY = {
  model: "Then the AI model stopped answering, so anything else you asked for isn't done.",
  time: "Then I ran out of time, so anything else you asked for isn't done.",
  steps: "That took more steps than I can do in one go, so ask again for anything that's missing.",
  lost: "Then the connection was lost, so anything else you asked for isn't done.",
};

/** Changes named in one line; a long list says how many more. */
const NAMED = 6;

function listed(calls: readonly TurnCall[]): string {
  const names = calls.slice(0, NAMED).map((c) => describeProposal(c.tool, c.module as AssistantScope, c.args));
  return `${names.join("; ")}${calls.length > NAMED ? `; and ${calls.length - NAMED} more` : ""}`;
}

/** The line for changes nobody knows the outcome of. */
export const unsureLine = (names: string) => `I can't tell if this went through, so check before you ask again: ${names}.`;

/** The reply for a turn that stopped after these changes, or null when it changed nothing and asking again is safe. */
export function stoppedReply(calls: readonly TurnCall[], why: keyof typeof WHY): string | null {
  const done = calls.filter((c) => c.ok);
  const unsure = calls.filter((c) => c.ok === undefined);
  if (!done.length && !unsure.length) return null;
  const failed = calls.filter((c) => c.ok === false);
  return [
    done.length ? `Done: ${listed(done)}.` : null,
    failed.length ? `Couldn't do: ${listed(failed)}.` : null,
    unsure.length ? unsureLine(listed(unsure)) : null,
    WHY[why],
  ]
    .filter(Boolean)
    .join(" ");
}
