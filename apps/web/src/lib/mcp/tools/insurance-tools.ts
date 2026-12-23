import { z } from "zod";
import {
  activePolicies,
  adoptableCostLines,
  bestQuote,
  cancelledPolicies,
  currencyForPolicyCountry,
  insuranceYearTotals,
  buildPolicy,
  compareSites,
  coverGaps,
  insuranceYearTotal,
  premiumLabel,
  renewalChange,
  renewalChecks,
  renewalNeedsCostsAmount,
  renewalPatch,
  renewalPhrase,
  sortPolicies,
  householdCurrency,
  INSURANCE_ADVICE_NOTE,
  INSURANCE_KINDS,
  INSURANCE_PERIODS,
  type InsuranceKind,
  type CostItem,
  type InsurancePolicy,
} from "@homeup/core";
import { personTimeZone, todayIn } from "@/lib/person-time-zone";
import { compact, fail, ISO_DATE, names, notAllMembers, ok, personToday, toolRegistrar, USER_IDS, type HouseholdTool, type HouseholdToolContext } from "../tool-kit";
import { linkedFiles, type LinkedFile } from "./linked-files";
import { linkedContacts, type LinkedContact } from "./linked-contacts";
import { latestUpdates, WAITING_ON, waitingInput, waitingNotes } from "./item-updates";
import { canSee } from "@homeup/core";

// Insurance: the household's policies (.docs/modules.md section 14). db
// applies insurance_policies' rule ("Just me" policies are only for the
// person who added them); the handlers check it again in code, because the
// privacy test's fake client ignores `or` filters.
//
// Writing premium_cents, renews_on, provider or in_costs is enough: the
// database keeps the Costs line, its bank rule and the renewal reminder in
// step (supabase/migrations/20261129150600_insurance.sql).
//
// A policy can be in another country and currency (20261130030000_insurance_
// two_countries): its money is in that currency, totals stay apart per
// currency, and only costs_cents (in the household's currency) reaches Costs.

const KIND = z.enum(INSURANCE_KINDS as unknown as [InsuranceKind, ...InsuranceKind[]]);
const CENTS = z.number().int().min(0).max(100_000_000);
const PERIOD = z.enum(["week", "fortnight", "month", "quarter", "year"]) satisfies z.ZodType<(typeof INSURANCE_PERIODS)[number]["value"]>;
const STATUS = z.enum(["active", "to_check", "cancelling", "cancelled"]);

export function insuranceTools(ctx: HouseholdToolContext): HouseholdTool[] {
  const { admin, userId, shared } = ctx;
  const { tools, tool, db, groupId } = toolRegistrar(ctx);

  const visible = (p: InsurancePolicy) => canSee("insurance_policies", p, { userId, shared });
  const policies = async () => (await db.rows<InsurancePolicy>("insurance_policies")).filter(visible);
  const findPolicy = async (id: string) => {
    const p = await db.row<InsurancePolicy>("insurance_policies", id);
    return p && visible(p) && p.status !== "skipped" && !p.deleted ? p : null;
  };
  // The household's region and currency, from its row: groups.currency, else
  // the region's. Never the app's household-currency store, which is
  // 'use client' and throws on the server.
  const household = async () => {
    const g = await db.group<{ region?: string | null; currency?: string | null }>("region, currency");
    return { region: g?.region ?? undefined, home: householdCurrency(g) };
  };
  const view = (p: InsurancePolicy, home: string, members: Map<string, string>, today: string) =>
    compact({
      id: p.id,
      kind: p.kind,
      status: p.status === "active" ? undefined : p.status,
      title: p.title,
      provider: p.provider,
      policy_number: p.policy_number,
      country: p.country,
      currency: p.currency,
      premium: premiumLabel(p, home),
      premium_cents: p.premium_cents,
      premium_period: p.premium_cents ? p.premium_period : undefined,
      renewal_premium_cents: p.renewal_premium_cents,
      renewal_change: renewalChange(p, home)?.text ?? null,
      excess_cents: p.excess_cents,
      starts_on: p.starts_on,
      renews_on: p.renews_on,
      renews: p.status === "cancelled" ? null : renewalPhrase(p, today),
      covers: [...(p.covered_user_ids ?? []).map((id) => members.get(id) ?? "someone"), ...(p.covered_other ? [p.covered_other] : [])],
      covered_user_ids: p.covered_user_ids?.length ? p.covered_user_ids : undefined,
      required_by: p.required_by,
      claims_phone: p.claims_phone,
      document_url: p.document_url,
      in_costs: p.in_costs || undefined,
      cost_item_id: p.cost_item_id,
      costs_line_adopted: p.cost_item_adopted || undefined,
      costs_cents: p.costs_cents,
      just_me: p.private || undefined,
      best_quote: bestQuote(p),
      notes: p.notes,
    });

  tool(
    "get_insurance_policies",
    {
      description:
        "Insurance: the household's policies, soonest renewal first. Each has an id (for update_insurance_policy and log_insurance_quote), kind, status (active unless shown: to_check, cancelling), country and currency when not the household's, provider, policy number, premium in its own currency, excess, start and renewal dates, who it covers, who requires it, claims phone, any quotes logged and the documents linked to it (files, ids for read_document) and its contacts (contacts, ids for get_contacts), who it waits on and for how many days (waiting_on) and its newest dated updates (updates; add one with add_update). cancelled lists past policies. year_totals gives a year of premiums per currency: never add or convert across currencies. Also covers the household might be missing (gaps), and, with policy_id, what to check before renewing, the Costs lines it could take over when it has none (adoptable_cost_lines, likely matches first), and the places to compare in the policy's country (none where Rooftap knows none). Suggestions are general information, not financial advice: say so.",
      inputSchema: { policy_id: z.string().optional() },
    },
    async ({ policy_id }) => {
      const [rows, timeZone, { region: reg, home }, members] = await Promise.all([policies(), personTimeZone(admin, userId), household(), names(admin, groupId)]);
      const today = todayIn(timeZone);
      const live = sortPolicies(activePolicies(rows));
      const past = cancelledPolicies(rows);
      const one = policy_id ? [...live, ...past].find((p) => p.id === policy_id) : null;
      if (policy_id && !one) return fail("Policy not found");
      const ids = rows.map((p) => p.id);
      const nameOf = (id: string) => (id === userId ? "you" : (members.get(id) ?? "someone"));
      const [files, contacts, waiting, updates] = await Promise.all([
        ctx.enabled.has("documents") ? linkedFiles(db, "insurance_policy", ids) : new Map<string, LinkedFile[]>(),
        ctx.enabled.has("contacts") ? linkedContacts(db, "insurance_policy", ids) : new Map<string, LinkedContact[]>(),
        waitingNotes(db, rows, ctx.enabled.has("contacts"), timeZone),
        latestUpdates(db, "insurance_policy", ids, nameOf, timeZone),
      ]);
      const withFiles = (p: InsurancePolicy) => ({
        ...view(p, home, members, today),
        files: files.get(p.id),
        contacts: contacts.get(p.id),
        waiting_on: waiting.get(p.id),
        updates: updates.get(p.id),
      });
      return ok(
        compact({
          today,
          year_total_cents: insuranceYearTotal(rows, home),
          year_totals: insuranceYearTotals(rows, home),
          policies: live.map(withFiles),
          cancelled: past.length ? past.map(withFiles) : undefined,
          gaps: coverGaps(rows, reg).map((g) => compact({ cover: g.label, add_as_kind: g.addKind, why: g.why, note: g.note })),
          ...(one
            ? {
                before_renewing: renewalChecks(one, home),
                adoptable_cost_lines: one.cost_item_id
                  ? undefined
                  : adoptableCostLines(one, await db.rows<CostItem>("cost_items"), rows)
                      .slice(0, 10)
                      .map(({ line, match }) => compact({ id: line.id, name: line.name, provider: line.provider, amount_cents: line.amount, cadence: line.cadence, looks_like_this_policy: match || undefined })),
                compare: compareSites(one.kind, one.country ?? reg).map((s) => ({ name: s.name, url: s.url, about: s.about })),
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
    status: STATUS.optional().describe("active, to_check (found, not confirmed), cancelling (still paid until it ends) or cancelled (kept as history)."),
    country: z.string().regex(/^[A-Za-z]{2}$/).nullable().optional().describe("ISO country code when not the household's own; sets the currency."),
    premium_cents: CENTS.nullable().optional(),
    premium_period: PERIOD.optional(),
    costs_cents: CENTS.nullable().optional().describe("For a policy in another currency: what leaves the household's account each period, in the household's currency. Only this reaches Costs."),
    covered_user_ids: USER_IDS.optional().describe("Household members the policy covers (names or user ids), as a list."),
    covered_other: z.string().max(120).nullable().optional().describe("Anyone else it covers."),
    starts_on: ISO_DATE.nullable().optional(),
    required_by: z.string().max(120).nullable().optional().describe("Who requires the cover, for example the bank."),
    document_url: z.string().url().startsWith("https://").max(2000).nullable().optional(),
    renewal_premium_cents: CENTS.nullable().optional(),
    excess_cents: CENTS.nullable().optional(),
    renews_on: ISO_DATE.nullable().optional(),
    claims_phone: z.string().max(40).nullable().optional(),
    in_costs: z.boolean().optional(),
    remind_days_before: z.number().int().min(0).max(120).optional(),
    notes: z.string().max(2000).nullable().optional(),
    cost_item_id: z
      .string()
      .optional()
      .describe(
        "Take over a Costs line the household already has (id from get_insurance_policies' adoptable_cost_lines or the Costs tools), instead of making a new one. Use it when Costs already has this premium, for example a line made from the bank payments: a second line would count it twice. The policy keeps that line's price in step but leaves its name and payments alone, and cancelling or removing the policy leaves the line as it is.",
      ),
  };
  type Fields = { [K in keyof typeof fields]?: z.infer<(typeof fields)[K]> };
  let homeRegion: string | undefined;
  let homeCurrency = "";
  /** Checks a Costs line a policy wants to take over; the error, or null when it can. */
  const adoptProblem = async (lineId: string, policyId: string | null): Promise<string | null> => {
    const line = await db.row<CostItem>("cost_items", lineId);
    if (!line || line.deleted) return "Costs line not found";
    if (line.archived) return "That Costs line is archived. Restore it in Costs first";
    const rows = await db.rows<InsurancePolicy>("insurance_policies");
    if (rows.some((p) => !p.deleted && p.id !== policyId && p.cost_item_id === lineId)) return "Another policy already uses that Costs line";
    return null;
  };
  /** Stops an adopted line counting, when the person asks: the policy never archives one by itself. */
  const archiveAdopted = async (p: InsurancePolicy) => {
    if (p.cost_item_adopted && p.cost_item_id) await db.update("cost_items", p.cost_item_id, { archived: true });
  };
  const ARCHIVE_LINE = z
    .boolean()
    .optional()
    .describe("With status cancelled or action remove, on a policy that took over an existing Costs line: also archive that line. Ask the person first.");

  const clean = (args: Fields): Partial<InsurancePolicy> => {
    const out: Partial<InsurancePolicy> = {};
    for (const [k, v] of Object.entries(args)) {
      if (v === undefined || !(k in fields)) continue;
      (out as Record<string, unknown>)[k] = typeof v === "string" ? v.trim() || null : v;
    }
    if (out.title === null) delete out.title;
    if (out.cost_item_id) {
      out.cost_item_adopted = true;
      out.in_costs = true;
    } else delete out.cost_item_id;
    if (out.country !== undefined) {
      const home = (homeRegion ?? "").toUpperCase();
      const code = out.country ? out.country.toUpperCase() : null;
      out.country = code && code !== home ? code : null;
      out.currency = currencyForPolicyCountry(out.country, homeCurrency);
    }
    return out;
  };

  tool(
    "add_insurance_policy",
    {
      description:
        "Insurance: add a policy. kind is one of " +
        INSURANCE_KINDS.join(", ") +
        ". Money is in cents of the policy's own currency (set country for a policy outside the household's country); premium_period is week, fortnight, month, quarter or year (default). With a premium in the household's currency, or costs_cents for another currency, it becomes a Costs line matched to the bank payment by provider; with renews_on a reminder task goes on Tasks remind_days_before (30) the renewal. Use status to_check for a policy found but not confirmed. Read a photo or PDF of the policy schedule and fill in what it shows.",
      inputSchema: { ...fields, kind: KIND, just_me: z.boolean().optional() },
    },
    async (args) => {
      if (await notAllMembers(db, args.covered_user_ids)) return fail("covered_user_ids must be household members");
      if (args.cost_item_id) {
        const problem = await adoptProblem(args.cost_item_id, null);
        if (problem) return fail(problem);
      }
      ({ region: homeRegion, home: homeCurrency } = await household());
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
        "Insurance: change a policy (id from get_insurance_policies), including a cancelled one. action renew moves the renewal date on a year and makes the renewal price the premium (the Costs line takes the new price from the old renewal date; for a policy in another currency also pass costs_cents, the new amount in the household's currency); action remove deletes it. To cancel, set status cancelled: it stays as history. Otherwise pass the fields to change; money is in cents of the policy's currency.",
      inputSchema: { policy_id: z.string(), action: z.enum(["renew", "remove"]).optional(), ...fields, archive_cost_line: ARCHIVE_LINE, waiting_on: WAITING_ON },
    },
    async ({ policy_id, action, archive_cost_line, waiting_on, ...rest }) => {
      const [p, today] = await Promise.all([findPolicy(policy_id), personToday(admin, userId)]);
      if (!p) return fail("Policy not found");
      if (await notAllMembers(db, rest.covered_user_ids)) return fail("covered_user_ids must be household members");
      if (rest.cost_item_id && rest.cost_item_id !== p.cost_item_id) {
        if (p.cost_item_id) return fail("This policy already has its own Costs line");
        const problem = await adoptProblem(rest.cost_item_id, p.id);
        if (problem) return fail(problem);
      }
      if (rest.cost_item_id === p.cost_item_id) delete rest.cost_item_id;
      ({ region: homeRegion, home: homeCurrency } = await household());
      if (action === "remove") {
        await db.remove("insurance_policies", p.id);
        if (archive_cost_line) await archiveAdopted(p);
        return ok({ ok: true, id: p.id, removed: true });
      }
      const patch: Record<string, unknown> = { ...(action === "renew" ? renewalPatch(p, today) : {}), ...clean(rest) };
      // By what the call makes of it: the new price can come with the renewal.
      const renewed = { ...p, renewal_premium_cents: (patch.premium_cents as number | null | undefined) ?? null };
      if (action === "renew" && rest.costs_cents === undefined && ctx.enabled.has("costs") && renewalNeedsCostsAmount(renewed, homeCurrency)) {
        return fail(`This policy is in ${p.currency}, so only the person knows its new amount in Costs. Ask them, then pass costs_cents in ${homeCurrency} (it is ${p.costs_cents} now).`);
      }
      if (waiting_on !== undefined) {
        const w = await waitingInput(db, { ...p, private: (patch.private as boolean | undefined) ?? p.private }, p.created_by, waiting_on, ctx.enabled.has("contacts"));
        if ("error" in w) return fail(w.error);
        Object.assign(patch, w.patch);
      }
      if (Object.keys(patch).length === 0) return fail("Nothing to change.");
      await db.update("insurance_policies", p.id, patch);
      if (archive_cost_line && patch.status === "cancelled") await archiveAdopted(p);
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
