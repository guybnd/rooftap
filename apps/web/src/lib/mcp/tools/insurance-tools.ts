import { z } from "zod";
import {
  activePolicies,
  bestQuote,
  buildPolicy,
  compareSites,
  coverGaps,
  insuranceYearTotal,
  premiumLabel,
  renewalChange,
  renewalChecks,
  renewalPatch,
  renewalPhrase,
  sortPolicies,
  INSURANCE_ADVICE_NOTE,
  INSURANCE_KINDS,
  type InsuranceKind,
  type InsurancePolicy,
} from "@homeup/core";
import { compact, fail, ISO_DATE, ok, personToday, toolRegistrar, type HouseholdTool, type HouseholdToolContext } from "../tool-kit";

// Insurance: the household's policies (.docs/modules.md section 14). db
// applies insurance_policies' rule ("Just me" policies are only for the
// person who added them); the handlers check it again in code, because the
// privacy test's fake client ignores `or` filters.
//
// Writing premium_cents, renews_on, provider or in_costs is enough: the
// database keeps the Costs line, its bank rule and the renewal reminder in
// step (supabase/migrations/20261129150600_insurance.sql).

const KIND = z.enum(INSURANCE_KINDS as unknown as [InsuranceKind, ...InsuranceKind[]]);
const CENTS = z.number().int().min(0).max(100_000_000);

export function insuranceTools(ctx: HouseholdToolContext): HouseholdTool[] {
  const { admin, userId, shared } = ctx;
  const { tools, tool, db, groupId } = toolRegistrar(ctx);

  const visible = (p: InsurancePolicy) => !p.private || (!shared && p.created_by === userId);
  const policies = async () => (await db.rows<InsurancePolicy>("insurance_policies")).filter(visible);
  const findPolicy = async (id: string) => {
    const p = await db.row<InsurancePolicy>("insurance_policies", id);
    return p && visible(p) && p.status === "active" ? p : null;
  };
  const region = async () => (await db.group<{ region?: string | null }>("region"))?.region ?? undefined;

  tool(
    "get_insurance_policies",
    {
      description:
        "Insurance: the household's policies, soonest renewal first. Each has an id (for update_insurance_policy and log_insurance_quote), kind, provider, policy number, premium, excess, renewal date and price, claims phone and any quotes logged. Also the yearly total, covers the household might be missing (gaps), and, with policy_id, what to check before renewing and the region's places to compare. Suggestions are general information, not financial advice: say so.",
      inputSchema: { policy_id: z.string().optional() },
    },
    async ({ policy_id }) => {
      const [rows, today, reg] = await Promise.all([policies(), personToday(admin, userId), region()]);
      const live = sortPolicies(activePolicies(rows));
      const one = policy_id ? live.find((p) => p.id === policy_id) : null;
      if (policy_id && !one) return fail("Policy not found");
      return ok(
        compact({
          today,
          year_total_cents: insuranceYearTotal(rows),
          policies: live.map((p) =>
            compact({
              id: p.id,
              kind: p.kind,
              title: p.title,
              provider: p.provider,
              policy_number: p.policy_number,
              premium: premiumLabel(p),
              premium_cents: p.premium_cents,
              premium_period: p.premium_period,
              renewal_premium_cents: p.renewal_premium_cents,
              renewal_change: renewalChange(p)?.text ?? null,
              excess_cents: p.excess_cents,
              renews_on: p.renews_on,
              renews: renewalPhrase(p, today),
              claims_phone: p.claims_phone,
              in_costs: p.in_costs || undefined,
              just_me: p.private || undefined,
              best_quote: bestQuote(p),
              notes: p.notes,
            }),
          ),
          gaps: coverGaps(rows, reg).map((g) => compact({ cover: g.label, add_as_kind: g.addKind, why: g.why, note: g.note })),
          ...(one
            ? {
                before_renewing: renewalChecks(one),
                compare: compareSites(one.kind, reg).map((s) => ({ name: s.name, url: s.url, about: s.about })),
                note: INSURANCE_ADVICE_NOTE,
              }
            : {}),
        }),
      );
    },
    { policies: [] },
  );

  const fields = {
    title: z.string().min(1).max(120).optional(),
    kind: KIND.optional(),
    provider: z.string().max(120).nullable().optional(),
    policy_number: z.string().max(80).nullable().optional(),
    premium_cents: CENTS.nullable().optional(),
    premium_period: z.enum(["year", "month"]).optional(),
    renewal_premium_cents: CENTS.nullable().optional(),
    excess_cents: CENTS.nullable().optional(),
    renews_on: ISO_DATE.nullable().optional(),
    claims_phone: z.string().max(40).nullable().optional(),
    in_costs: z.boolean().optional(),
    remind_days_before: z.number().int().min(0).max(120).optional(),
    notes: z.string().max(2000).nullable().optional(),
  };
  type Fields = { [K in keyof typeof fields]?: z.infer<(typeof fields)[K]> };
  const clean = (args: Fields): Partial<InsurancePolicy> => {
    const out: Partial<InsurancePolicy> = {};
    for (const [k, v] of Object.entries(args)) {
      if (v === undefined || !(k in fields)) continue;
      (out as Record<string, unknown>)[k] = typeof v === "string" ? v.trim() || null : v;
    }
    if (out.title === null) delete out.title;
    return out;
  };

  tool(
    "add_insurance_policy",
    {
      description:
        "Insurance: add a policy. kind is one of " +
        INSURANCE_KINDS.join(", ") +
        ". Money is in cents; premium_period is year (default) or month. With a premium it becomes a Costs line matched to the bank payment by provider, and with renews_on a reminder task goes on Tasks remind_days_before (30) the renewal. Read a photo or PDF of the policy schedule and fill in what it shows.",
      inputSchema: { ...fields, kind: KIND, just_me: z.boolean().optional() },
    },
    async (args) => {
      const rows = await db.rows<InsurancePolicy>("insurance_policies");
      const base = buildPolicy({ id: crypto.randomUUID(), groupId, kind: args.kind, title: args.title, createdBy: userId, inCosts: true, remind: true });
      const row = { ...base, ...clean(args), kind: args.kind, private: !!args.just_me };
      // A cover once skipped as "not for us" comes back once it is added.
      const skipped = rows.filter((p) => p.status === "skipped" && p.kind === row.kind).map((p) => p.id);
      // The database stamps created_at and updated_at.
      const insert: Partial<InsurancePolicy> = { ...row };
      delete insert.created_at;
      delete insert.updated_at;
      await db.insert("insurance_policies", insert);
      if (skipped.length) await db.remove("insurance_policies", skipped);
      return ok(compact({ ok: true, id: row.id, title: row.title, renews_on: row.renews_on, in_costs: row.in_costs && !!row.premium_cents }));
    },
    null,
  );

  tool(
    "update_insurance_policy",
    {
      description:
        "Insurance: change a policy (id from get_insurance_policies). action renew moves the renewal date on a year and makes the renewal price the premium (the Costs line takes the new price from the old renewal date); action remove deletes it. Otherwise pass the fields to change; money is in cents.",
      inputSchema: { policy_id: z.string(), action: z.enum(["renew", "remove"]).optional(), ...fields },
    },
    async ({ policy_id, action, ...rest }) => {
      const [p, today] = await Promise.all([findPolicy(policy_id), personToday(admin, userId)]);
      if (!p) return fail("Policy not found");
      if (action === "remove") {
        await db.remove("insurance_policies", p.id);
        return ok({ ok: true, id: p.id, removed: true });
      }
      const patch = { ...(action === "renew" ? renewalPatch(p, today) : {}), ...clean(rest) };
      if (Object.keys(patch).length === 0) return fail("Nothing to change.");
      await db.update("insurance_policies", p.id, patch);
      return ok(compact({ ok: true, id: p.id, title: patch.title ?? p.title, renews_on: patch.renews_on ?? p.renews_on, premium_cents: patch.premium_cents ?? p.premium_cents }));
    },
    null,
  );

  tool(
    "log_insurance_quote",
    {
      description: "Insurance: keep a quote the household got while comparing, against one policy (id from get_insurance_policies). cents is the price for the same period as the policy's premium.",
      inputSchema: { policy_id: z.string(), provider: z.string().min(1).max(120), cents: CENTS, on: ISO_DATE.optional(), note: z.string().max(300).optional() },
    },
    async ({ policy_id, provider, cents, on, note }) => {
      const [p, today] = await Promise.all([findPolicy(policy_id), personToday(admin, userId)]);
      if (!p) return fail("Policy not found");
      const quote = compact({ provider: provider.trim(), cents, on: on ?? today, note: note?.trim() || null });
      await db.update("insurance_policies", p.id, { quotes: [...(p.quotes ?? []), quote] });
      return ok({ ok: true, id: p.id, quotes: (p.quotes?.length ?? 0) + 1 });
    },
    null,
  );

  return tools;
}
