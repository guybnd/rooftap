import { reportError } from "@homeup/core";
import { aiBlockedMessage, isKeptFrom, parseScoutFollowUp, scoutAsksUsed, scoutBriefChanges, scoutLatestRun, scoutRefineLine, SCOUT_THREAD_MAX_ASKS, type ScoutMessage } from "@homeup/core";
import { AiBlockedError, aiBlockedResponse } from "@/lib/ai/access";
import { llmClient } from "@/lib/assistant/llm";
import { scoutBrain, sourceSearch, startScoutRun } from "@/lib/shopper/scout";
import { readThread, runFollowUp, threadRoot } from "@/lib/shopper/scout-thread";
import { refuse } from "@/lib/api-route";
import { shopperRoute } from "@/lib/shopper/route-helpers";

// A follow-up in a Scout thread. The person's message is saved first, then
// Scout either answers in words or, when the person changed what they want,
// starts a new run in the same thread and says what it changed. Questions use
// the household's AI key (or the server's within the plan) without spending
// the monthly Scout runs; a new search spends one like any other run.
export const maxDuration = 60;

export const POST = shopperRoute<{ id: string }>({}, async (req) => {
  const { id } = req.params;
  const parsed = parseScoutFollowUp(await req.jsonOrNull());
  if ("error" in parsed) return refuse(400, parsed.error);

  const thread = await readThread(req.admin, id);
  if (!thread || threadRoot(thread).group_id !== req.group.id || isKeptFrom(threadRoot(thread), req.userId)) return refuse(404, "Not found");
  const root = threadRoot(thread);
  if (scoutAsksUsed(thread.messages) >= SCOUT_THREAD_MAX_ASKS) {
    return refuse(429, "This search has had a lot of questions. Start a new Scout search to keep going.");
  }
  const pick = parsed.pick_id ? (thread.picks.find((p) => p.id === parsed.pick_id) ?? null) : null;

  const decided = await scoutBrain(req.admin, req.group.id, { newRun: false });
  if ("blocked" in decided) return aiBlockedResponse(new AiBlockedError(decided.blocked));

  const save = async (row: Partial<ScoutMessage>): Promise<ScoutMessage | null> => {
    const { data, error } = await req.admin
      .from("shopper_scout_messages")
      .insert({ group_id: req.group.id, thread_id: root.id, created_by: req.userId, ...row })
      .select("*")
      .single();
    if (error) reportError("[scout] could not save message", error.message);
    return (data as ScoutMessage | null) ?? null;
  };

  const asked = await save({ role: "user", text: parsed.text, pick_id: pick?.id ?? null });
  if (!asked) return refuse(500, "Could not send that. Try again.");

  let outcome: Awaited<ReturnType<typeof runFollowUp>>;
  try {
    outcome = await runFollowUp(thread, { text: parsed.text, pick }, req.group, {
      brain: decided.brain,
      llm: llmClient(decided.brain.connection),
      search: sourceSearch(req.group, (scoutLatestRun(thread) ?? root).brief),
    });
  } catch (err) {
    reportError("[scout] follow-up failed", root.id, err instanceof Error ? err.message : err);
    outcome = { kind: "error", text: "Scout hit a problem talking to the AI model. Try again in a minute." };
  }

  if (outcome.kind !== "refine") {
    const answer = await save({ role: "scout", text: outcome.text });
    return { messages: [asked, answer].filter(Boolean) };
  }

  // A new search spends a run, so it checks the plan's allowance this time.
  const forRun = await scoutBrain(req.admin, req.group.id);
  if ("blocked" in forRun) {
    const why =
      forRun.blocked === "ai_allowance_used"
        ? "This month's Scout searches on Rooftap's key are used up. Add your household's own AI key in Settings > AI keys to keep going."
        : aiBlockedMessage(forRun.blocked);
    const answer = await save({ role: "scout", text: `I can't search again right now. ${why}` });
    return { messages: [asked, answer].filter(Boolean) };
  }
  const previous = (scoutLatestRun(thread) ?? root).brief;
  const run = await startScoutRun(req.admin, req.group, req.userId, outcome.brief, forRun.brain, { threadId: root.id, hiddenFrom: root.hidden_from ?? [] });
  if (!run) {
    const answer = await save({ role: "scout", text: "I couldn't start the new search. Try again." });
    return { messages: [asked, answer].filter(Boolean) };
  }
  const answer = await save({ role: "scout", text: scoutRefineLine(outcome.summary, scoutBriefChanges(previous, outcome.brief)), search_id: run.id });
  return { messages: [asked, answer].filter(Boolean), search: run };
});
