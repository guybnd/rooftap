import { extractMemoryMarkers, REMEMBER_TOOL, toolStatus, visibleDraftText, withoutMadeUpLinks } from "@homeup/core";
import type { ChatImage, ChatMessage, LlmClient, LlmStep, ToolCall } from "./llm";
import type { AssistantTool } from "./tools";
import { stoppedReply, type TurnCall } from "./stopped-turn";
import { outcomeUnknown } from "@/lib/unknown-outcome";

// HOUP-442: one assistant turn. Sends the conversation to the model, runs
// the tools it asks for (or holds them as proposals under trust "ask"), and
// loops until the model answers or the step cap is reached. Pure apart from
// the injected model client and tool handlers, so routes, Telegram and
// routines all share it and tests can drive it with a scripted model.

export const MAX_STEPS = 8;

/** Room for one model call's answer: a long recipe or a week's plan fits. */
export const TURN_MAX_TOKENS = 4096;

/** Tool output sent back to the model is capped to keep turns cheap. */
export const MAX_TOOL_RESULT_CHARS = 12_000;

export interface Proposal {
  toolCallId: string;
  tool: string;
  module: string;
  args: Record<string, unknown>;
}

export interface TurnInput {
  llm: LlmClient;
  model: string;
  system: string;
  /** Earlier messages in the context window, oldest first. */
  history: ChatMessage[];
  userText: string;
  /** Photos sent with the message, for the model to look at. */
  userImages?: ChatImage[];
  /** The messages already carry words from outside the household (a file's, in an ask from the Filed card). */
  outside?: boolean;
  tools: AssistantTool[];
  maxSteps?: number;
  /**
   * Wall-clock limits (epoch ms), so a turn ends inside the server's time
   * limit with an answer instead of being cut off: after `answerBy` the
   * model gets no more tools and must answer with what it has; a model
   * call still going at `giveUpAt` fails the turn with TurnTimeoutError.
   */
  deadline?: { answerBy: number; giveUpAt: number };
  /** Called as each model call and tool finishes, for the server log (a turn cut off never reaches its summary line). */
  onEvent?: (event: { kind: "llm" | "tool"; name?: string; ms: number; step: number }) => void;
  /** Keeps what the turn changes as it goes, so a turn cut off half way is never done twice (turn-journal.ts). */
  journal?: ChangeJournal;
  /** The turn as it happens, for a streamed reply (HOUP-509): each new model call, what the tools are doing, and the answer's text. */
  onStream?: (event: TurnStreamEvent) => void;
}

export interface ChangeJournal {
  /** Called before a step's changes run; they only run once this has resolved. */
  begin: (calls: TurnCall[]) => Promise<void>;
  /** Called as each of those calls ends, with `ok` (none when its outcome is unknown) and `result` filled in. */
  ended: () => void;
  /** Resolves once everything ended so far is kept. */
  settled: () => Promise<void>;
}

export type TurnStreamEvent = { type: "step" } | { type: "status"; text: string } | { type: "text"; text: string };

export class TurnTimeoutError extends Error {
  constructor() {
    super("The assistant took too long to answer.");
  }
}

export const OUT_OF_TIME_REPLY = "I ran out of time before I could finish that. Try asking again, or ask for less at once.";

/** Added to an answer the provider cut at its limit. */
export const CUT_OFF_NOTE = "That's as much as fits in one message. Ask me to carry on for the rest.";

const NOTHING_FIT_REPLY = "My answer was too long to send. Try asking for less at once.";

/** What the model reads for a call that arrived unfinished. */
const BROKEN_CALL = JSON.stringify({ error: "This call was cut off before it was complete, so nothing was done. Send it again, shorter or split into smaller calls." });

/** Added to the system prompt once time is short. */
export const ANSWER_NOW_NOTE =
  "Time is nearly up for this message: don't call any more tools. Answer now with what you already found, and say briefly if something is left to check.";

function before<T>(work: Promise<T>, at: number | undefined): Promise<T> {
  if (at === undefined) return work;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new TurnTimeoutError()), Math.max(0, at - Date.now()));
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

export interface TurnResult {
  /** What the person sees, with memory markers removed. */
  reply: string;
  /** Facts to save now. In a turn that read outside words they are proposals instead (REMEMBER_TOOL). */
  memories: string[];
  /** Assistant and tool messages produced this turn, in order (the user message not included). */
  messages: ChatMessage[];
  proposals: Proposal[];
  inputTokens: number;
  outputTokens: number;
  steps: number;
  /** Tools that ran (not proposals), for the activity line and Undo. No `ok`: nobody knows if it went through. */
  ran: { tool: string; module: string; args: Record<string, unknown>; ok: boolean | undefined; write: boolean; result?: string }[];
  /** Why the turn stopped before the model was done, when it had already changed something. */
  failure?: unknown;
  /** Where the time went: each model call, and each tool that ran, in milliseconds. */
  timing: { llmMs: number[]; tools: { tool: string; ms: number }[] };
}

export const STEP_LIMIT_REPLY = "That took more steps than I can do in one go. Could you break it into smaller asks?";

function capped(text: string): string {
  return text.length > MAX_TOOL_RESULT_CHARS ? `${text.slice(0, MAX_TOOL_RESULT_CHARS)}… (truncated)` : text;
}

/** What the model reads with a change whose answer never came, so it doesn't make it a second time. */
const MAYBE_DONE = "No answer came back, so this may have gone through all the same. Don't do it again: look it up if you can, and tell the person you can't be sure.";

const okOf = (result: { isError?: boolean; unsure?: boolean }) => (result.isError ? (result.unsure ? undefined : false) : true);

function resultText(result: { content: { text: string }[] }): string {
  return result.content.map((c) => c.text).join("\n");
}

const held = (tool: AssistantTool, hold: boolean) => tool.gate === "propose" || (hold && !tool.lookup);

async function handleCall(
  call: ToolCall,
  byName: Map<string, AssistantTool>,
  out: CallOut,
  hold: boolean,
  change?: TurnCall
): Promise<string> {
  if (call.broken) return BROKEN_CALL;
  const tool = byName.get(call.name);
  if (!tool) return JSON.stringify({ error: `No tool called ${call.name} is available.` });
  if (held(tool, hold)) {
    out.proposals.push({ toolCallId: call.id, tool: tool.name, module: tool.module, args: call.args });
    return JSON.stringify({ status: "proposed", note: "Held for the person's OK. Tell them what you proposed; it has not happened yet." });
  }
  const started = Date.now();
  const ended = (ok: boolean | undefined, result?: string) => {
    if (!change) return;
    Object.assign(change, { ok, ...(result === undefined ? {} : { result }) });
    out.journal?.ended();
  };
  try {
    const result = await tool.run(call.args);
    const text = resultText(result);
    const ok = okOf(result);
    ended(ok, text);
    out.ran.push({ tool: tool.name, module: tool.module, args: call.args, ok, write: !tool.lookup, ...(tool.lookup ? {} : { result: text }) });
    return ok === undefined && !tool.lookup ? JSON.stringify({ error: failureReason(text), note: MAYBE_DONE }) : capped(text);
  } catch (e) {
    const ok = outcomeUnknown(e) ? undefined : false;
    ended(ok);
    out.ran.push({ tool: tool.name, module: tool.module, args: call.args, ok, write: !tool.lookup });
    return JSON.stringify({ error: e instanceof Error ? e.message : "Tool failed", ...(ok === undefined && !tool.lookup ? { note: MAYBE_DONE } : {}) });
  } finally {
    const ms = Date.now() - started;
    out.timing.tools.push({ tool: tool.name, ms });
    out.onTool?.(tool.name, ms);
  }
}

/**
 * Whether this conversation holds words nobody in the household wrote: a
 * photo, a file's words in the ask, or an answer from a tool that reads
 * outside text. A tool no longer offered counts too, since what it read is
 * unknown. `only: "text"` counts files, photos and pages, not household lists
 * that hold a few outside names.
 */
function readOutsideWords(input: TurnInput, conversation: ChatMessage[], byName: Map<string, AssistantTool>, only?: "text"): boolean {
  if (input.outside) return true;
  return conversation.some((m) => {
    if (m.role === "user") return !!m.images?.length;
    if (m.role !== "tool") return false;
    const tool = byName.get(m.name);
    return tool ? (only ? tool.outside === only : !!tool.outside) : true;
  });
}

/** What the turn read or was told, word for word: a link in it is one the model did not write. */
function seenText(input: TurnInput, conversation: ChatMessage[], byName: Map<string, AssistantTool>): string {
  const read = conversation.filter((m) => m.role === "user" || (m.role === "tool" && byName.get(m.name)?.lookup));
  return [input.system, ...read.map((m) => m.content)].join("\n");
}

/**
 * The reply as the person gets it. After outside words, what the model wants
 * to remember waits for a yes, and a link it wrote itself shows as its site:
 * both could be a hostile file's or page's doing (core outside-text.ts).
 */
function settleReply(result: TurnResult, text: string, input: TurnInput, conversation: ChatMessage[], byName: Map<string, AssistantTool>): string {
  const { cleanedText, memories } = extractMemoryMarkers(text);
  if (!readOutsideWords(input, conversation, byName)) {
    result.memories = memories;
    return (result.reply = cleanedText);
  }
  memories.slice(0, HELD_MEMORIES_MAX).forEach((fact, i) =>
    result.proposals.push({ toolCallId: `remember-${result.steps}-${i}`, tool: REMEMBER_TOOL, module: "assistant", args: { fact } })
  );
  return (result.reply = withoutMadeUpLinks(cleanedText, seenText(input, conversation, byName)));
}

/** More than this many facts from one turn is not a person's ask. */
const HELD_MEMORIES_MAX = 3;

type CallOut = Pick<TurnResult, "proposals" | "ran" | "timing"> & { journal?: ChangeJournal; onTool?: (name: string, ms: number) => void };

/**
 * Runs one step's calls. Lookups run side by side (a model often asks for
 * several at once, and each may be a round trip to Home Assistant); changes
 * run one after another, in the order asked, after the lookups.
 */
async function handleCalls(calls: ToolCall[], byName: Map<string, AssistantTool>, out: CallOut, hold: boolean) {
  const contents = new Array<string>(calls.length);
  const lookups = calls.flatMap((c, i) => (byName.get(c.name)?.lookup && byName.get(c.name)?.gate === "run" ? [i] : []));
  await Promise.all(lookups.map(async (i) => (contents[i] = await handleCall(calls[i], byName, out, hold))));
  const changes = calls.map((c): TurnCall | undefined => {
    const tool = byName.get(c.name);
    return tool && !tool.lookup && !c.broken && !held(tool, hold) ? { tool: tool.name, module: tool.module, args: c.args } : undefined;
  });
  const making = changes.filter((c) => c !== undefined);
  if (making.length) await out.journal?.begin(making);
  for (let i = 0; i < calls.length; i++) if (contents[i] === undefined) contents[i] = await handleCall(calls[i], byName, out, hold, changes[i]);
  if (making.length) await out.journal?.settled();
  return contents;
}

export async function runAssistantTurn(input: TurnInput): Promise<TurnResult> {
  const maxSteps = input.maxSteps ?? MAX_STEPS;
  const byName = new Map(input.tools.map((t) => [t.name, t]));
  const specs = input.tools.map(({ name, description, parameters }) => ({ name, description, parameters }));
  const conversation: ChatMessage[] = [
    ...input.history,
    { role: "user", content: input.userText, ...(input.userImages?.length ? { images: input.userImages } : {}) },
  ];
  const result: TurnResult = { reply: "", memories: [], messages: [], proposals: [], inputTokens: 0, outputTokens: 0, steps: 0, ran: [], timing: { llmMs: [], tools: [] } };

  const out: CallOut = {
    proposals: result.proposals,
    ran: result.ran,
    timing: result.timing,
    journal: input.journal,
    onTool: (name, ms) => input.onEvent?.({ kind: "tool", name, ms, step: result.steps }),
  };

  /** Ends the turn early: what it changed is said, or `otherwise` when it changed nothing. */
  const stop = (why: "model" | "time" | "steps", otherwise: string) => {
    result.reply = stoppedReply(result.ran.filter((r) => r.write), why) ?? otherwise;
    result.messages.push({ role: "assistant", content: result.reply });
    return result;
  };

  const failed = (e: unknown) => {
    // Nothing changed, and that is certain: the error goes back and asking again is safe.
    if (!result.ran.some((r) => r.write && r.ok !== false)) throw e;
    result.failure = e;
    return stop(e instanceof TurnTimeoutError ? "time" : "model", "");
  };

  for (let step = 0; step < maxSteps; step++) {
    const asked = Date.now();
    if (step > 0) input.onStream?.({ type: "step" });
    // Memory markers are cut from the reply, so they never stream either.
    let raw = "";
    let shown = "";
    const stream = input.onStream;
    const onText = stream
      ? (delta: string) => {
          raw += delta;
          const visible = visibleDraftText(raw);
          if (visible.length > shown.length && visible.startsWith(shown)) {
            stream({ type: "text", text: visible.slice(shown.length) });
            shown = visible;
          }
        }
      : undefined;
    // Out of time for more lookups: the model answers with what it has.
    const hurry = !!input.deadline && asked >= input.deadline.answerBy;
    let res: LlmStep;
    try {
      res = await before(
        input.llm({
          model: input.model,
          system: hurry ? `${input.system}\n\n${ANSWER_NOW_NOTE}` : input.system,
          messages: conversation,
          // Still offered, since the history holds tool calls (some providers refuse those without tools).
          tools: specs,
          maxTokens: TURN_MAX_TOKENS,
          ...(onText ? { onText } : {}),
        }),
        input.deadline?.giveUpAt
      );
    } catch (e) {
      return failed(e);
    }
    result.timing.llmMs.push(Date.now() - asked);
    input.onEvent?.({ kind: "llm", ms: Date.now() - asked, step });
    result.steps++;
    result.inputTokens += res.inputTokens;
    result.outputTokens += res.outputTokens;

    // Asked to answer but reached for another tool anyway: stop here. The words
    // that came with the call are about what it would have done, so they go too.
    if (hurry && (res.toolCalls.length > 0 || !res.text.trim())) return stop("time", OUT_OF_TIME_REPLY);

    if (res.toolCalls.length === 0) {
      let reply = settleReply(result, res.text, input, conversation, byName);
      if (res.cut) {
        // A marker still being written at the limit is no part of the answer.
        const whole = visibleDraftText(reply).trim();
        reply = result.reply = whole ? `${whole}\n\n${CUT_OFF_NOTE}` : NOTHING_FIT_REPLY;
      }
      const final: ChatMessage = { role: "assistant", content: reply };
      result.messages.push(final);
      return result;
    }

    const assistant: ChatMessage = { role: "assistant", content: res.text, toolCalls: res.toolCalls };
    conversation.push(assistant);
    result.messages.push(assistant);
    const ranBefore = result.ran.length;
    const proposedBefore = result.proposals.length;
    // After a file or a page every change waits for a yes, also in a household
    // set to Act (HOUP-1087): the change could be the file's idea.
    const hold = readOutsideWords(input, conversation, byName, "text");
    const status = toolStatus(
      res.toolCalls.flatMap((c) => {
        const tool = byName.get(c.name);
        return tool && tool.gate === "run" && (tool.lookup || !hold) ? [{ tool: tool.name, module: tool.module, lookup: tool.lookup, args: c.args }] : [];
      })
    );
    if (status) input.onStream?.({ type: "status", text: status });
    let contents: string[];
    try {
      contents = await handleCalls(res.toolCalls, byName, out, hold);
    } catch (e) {
      return failed(e);
    }
    res.toolCalls.forEach((call, i) => {
      const toolMessage: ChatMessage = { role: "tool", toolCallId: call.id, name: call.name, content: contents[i] };
      conversation.push(toolMessage);
      result.messages.push(toolMessage);
    });

    // A step that only made changes, all of which went through, and already
    // said so: that line is the answer, without another model call to
    // write it (about a second and a half). Anything else goes back to the model.
    const ran = result.ran.slice(ranBefore);
    const confirmation = extractMemoryMarkers(res.text);
    if (
      confirmation.cleanedText &&
      result.proposals.length === proposedBefore &&
      ran.length === res.toolCalls.length &&
      ran.every((r) => r.ok && failedItems(r.result).length === 0) &&
      res.toolCalls.every((c) => !byName.get(c.name)?.lookup)
    ) {
      // The line moves to the end, so the stored turn reads change, result, reply.
      assistant.content = "";
      result.messages.push({ role: "assistant", content: settleReply(result, res.text, input, conversation, byName) });
      return result;
    }
  }

  return stop("steps", STEP_LIMIT_REPLY);
}

/**
 * Runs held proposals once the person confirms, through the same tools
 * (ignoring the gate: the tap is the OK). Each tool must still be offered,
 * so a module switched off or a trust level lowered since then wins.
 */
/**
 * Why a change failed, in a few words a person can read: the error a tool
 * returned (often JSON like {"error": "..."}), squeezed onto one short line.
 */
export function failureReason(text: string): string {
  let reason = text;
  try {
    const parsed = JSON.parse(text) as unknown;
    if (parsed && typeof parsed === "object") {
      const o = parsed as Record<string, unknown>;
      const picked = [o.error, o.message, o.detail].find((v) => typeof v === "string" && v.trim());
      if (typeof picked === "string") reason = picked;
    }
  } catch {
    // Plain text is the reason as it is.
  }
  reason = reason.replace(/\s+/g, " ").trim().replace(/[.\s]+$/, "");
  return reason.length > 160 ? `${reason.slice(0, 157)}...` : reason;
}

export async function executeProposals(proposals: Proposal[], tools: AssistantTool[]) {
  const byName = new Map(tools.map((t) => [t.name, t]));
  const outcomes: { tool: string; ok: boolean | undefined; text: string }[] = [];
  for (const p of proposals) {
    const tool = byName.get(p.tool);
    if (!tool) {
      outcomes.push({ tool: p.tool, ok: false, text: "That change is no longer allowed." });
      continue;
    }
    try {
      const res = await tool.run(p.args);
      outcomes.push({ tool: p.tool, ok: okOf(res), text: resultText(res) });
    } catch (e) {
      outcomes.push({ tool: p.tool, ok: outcomeUnknown(e) ? undefined : false, text: e instanceof Error ? e.message : "Tool failed" });
    }
  }
  return outcomes;
}

/**
 * The items a tool could not change, for a note a person reads. A tool that
 * changes many at once can do some and not others: it then answers ok with
 * `failed: [{title, error}]`.
 */
export function failedItems(text: string | undefined): string[] {
  if (!text?.includes('"failed"')) return [];
  try {
    const list = (JSON.parse(text) as { failed?: unknown } | null)?.failed;
    if (!Array.isArray(list)) return [];
    return (list as { title?: unknown; error?: unknown }[]).map(({ title, error }) => {
      const reason = typeof error === "string" ? failureReason(error) : "";
      return `"${String(title ?? "")}"${reason ? ` (${reason})` : ""}`;
    });
  } catch {
    return [];
  }
}
