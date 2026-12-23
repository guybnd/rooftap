import { MEMORY_MAX, oneLine, REMEMBER_TOOL } from "@homeup/core";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fail, failWith } from "@/lib/mcp/tool-kit";
import type { AssistantTool } from "./tools";

/** Facts as assistant_memories rows, from a reply's markers or a held one the person said yes to. */
export function rememberedRows(facts: readonly string[], who: { groupId: string; userId: string; owner: string | null }) {
  return facts.map((fact) => ({
    group_id: who.groupId,
    text: oneLine(fact, MEMORY_MAX),
    source: "agent",
    created_by: who.userId,
    owner_id: who.owner,
  }));
}

/**
 * Saves a held memory once the person says yes (engine.ts settleReply). Used
 * only to carry out a proposal: the model is never offered it.
 */
export function rememberTool(admin: SupabaseClient, who: { groupId: string; userId: string; owner: string | null }): AssistantTool {
  return {
    name: REMEMBER_TOOL,
    description: "Keep a fact for later chats.",
    parameters: { type: "object", properties: { fact: { type: "string" } }, required: ["fact"] },
    module: "assistant",
    gate: "propose",
    run: async (args) => {
      const rows = rememberedRows([typeof args.fact === "string" ? args.fact : ""], who).filter((r) => r.text);
      if (!rows.length) return fail("Nothing to remember");
      const { error } = await admin.from("assistant_memories").insert(rows);
      return error
        ? failWith(error, "Not saved")
        : { content: [{ type: "text", text: JSON.stringify({ ok: true, remembered: rows[0].text }) }] };
    },
  };
}
