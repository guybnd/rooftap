"use client";

// HOUP-444: Settings > Assistant, the money side. "Spending" is the
// household's own controls (monthly budget, what happens at the limit, when
// to warn, how much each reply remembers, how long a quick ask stays open);
// "Usage" is what was spent in a month, by person (with each person's
// allowance and a lookups-only switch), by feature and by model. The meter is
// local to the budget it measures (H3). Owners change things; everyone sees.
// Native twin: apps/mobile/src/features/settings/panels/assistant-spending.tsx.

import { ChevronLeft, ChevronRight, PiggyBank, ReceiptText } from "@/components/ui/icons";
import {
  ASSISTANT_NUMBER_SETTINGS,
  AT_LIMIT_HELP,
  budgetMeter,
  formatCents,
  formatMicros,
  formatTokens,
  useAssistantSpending,
  useMoneyField,
  useNumberField,
  type AssistantUsage,
  type AtLimit,
  type MemberLimitPatch,
  type UsageSlice,
  SPENDING_METER_CLASS,
} from "@homeup/core";
import { assistantApi } from "@/lib/assistant-client";
import { Input } from "@/components/ui/input";
import { ProgressBar } from "@/components/ui/progress-bar";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { SettingsInset, SettingsLabel, SettingsPanel } from "@/components/settings-panel";

const AT_LIMIT: { value: AtLimit; label: string }[] = [
  { value: "warn", label: "Warn" },
  { value: "cheap", label: "Cheaper model" },
  { value: "stop", label: "Stop" },
];

/** A meter for spend against one budget, or nothing when there is no budget. */
function BudgetMeter({ spentMicros, budgetCents, warnAtPercent }: { spentMicros: number; budgetCents: number | null; warnAtPercent: number }) {
  const meter = budgetMeter(spentMicros, budgetCents, warnAtPercent);
  if (!meter) return null;
  return <ProgressBar value={meter.percent} total={100} fillClassName={SPENDING_METER_CLASS[meter.tone]} status={meter.tone === "ok" ? "fine" : undefined} />;
}

function NumberRow({
  title,
  caption,
  value,
  min,
  max,
  disabled,
  onSave,
}: {
  title: string;
  caption: string;
  value: number;
  min: number;
  max: number;
  disabled: boolean;
  onSave: (n: number) => void;
}) {
  const field = useNumberField(value, { min, max, onSave });
  return (
    <div className="flex min-h-[52px] items-center gap-3 px-3.5 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-foreground">{title}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{caption}</p>
      </div>
      <Input
        inputMode="numeric"
        aria-label={title}
        value={field.text}
        disabled={disabled}
        onChange={(e) => field.type(e.target.value)}
        onBlur={field.leave}
        className="w-20 text-right tabular-nums"
      />
    </div>
  );
}

function MoneyInput({
  value,
  placeholder,
  label,
  disabled,
  onSave,
  className,
  inputClassName,
}: {
  value: number | null;
  placeholder: string;
  label: string;
  disabled: boolean;
  onSave: (cents: number | null) => void;
  className: string;
  inputClassName?: string;
}) {
  const field = useMoneyField(value, onSave);
  return (
    <div className={cn("relative", className)}>
      <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">$</span>
      <Input
        inputMode="decimal"
        aria-label={label}
        placeholder={placeholder}
        value={field.text}
        disabled={disabled}
        onChange={(e) => field.type(e.target.value)}
        onBlur={field.leave}
        className={cn("pl-6 text-right tabular-nums", inputClassName)}
      />
    </div>
  );
}

function Slices({ label, slices }: { label: string; slices: UsageSlice[] }) {
  if (slices.length === 0) return null;
  return (
    <div className="space-y-2">
      <SettingsLabel>{label}</SettingsLabel>
      <SettingsInset>
        {slices.map((s) => (
          <div key={s.key} className="flex min-h-[44px] items-center gap-3 px-3.5 py-2">
            <p className="min-w-0 flex-1 truncate text-sm text-foreground">{s.label}</p>
            <p className="shrink-0 text-xs text-muted-foreground tabular-nums">
              {s.turns} {s.turns === 1 ? "reply" : "replies"} · {formatTokens(s.tokens)} tokens
            </p>
            <p className="w-16 shrink-0 text-right text-sm font-medium text-foreground tabular-nums">{formatMicros(s.costMicros)}</p>
          </div>
        ))}
      </SettingsInset>
    </div>
  );
}

export function AssistantSpending() {
  const spending = useAssistantSpending(assistantApi);
  const { settings, isOwner, usage, save } = spending;
  const total = usage?.summary.costMicros ?? 0;

  return (
    <div className="space-y-4">
      <SettingsPanel
        icon={PiggyBank}
        title="Spending"
        description="A monthly budget for the whole household. With no budget there's no limit."
      >
        {settings && (
          <div className="space-y-3">
            <SettingsInset>
              <div className="flex min-h-[52px] items-center gap-3 px-3.5 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground">Monthly budget</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">In US dollars, the currency model providers bill in.</p>
                </div>
                <MoneyInput
                  value={settings.monthlyBudgetCents}
                  placeholder="No budget"
                  label="Monthly budget"
                  disabled={!isOwner}
                  onSave={(monthlyBudgetCents) => save({ monthlyBudgetCents })}
                  className="w-28"
                />
              </div>
              <div className="space-y-2 px-3.5 py-3">
                <p className="text-sm font-medium text-foreground">At the limit</p>
                <SegmentedControl<AtLimit>
                  ariaLabel="At the limit"
                  size="sm"
                  value={settings.atLimit}
                  options={AT_LIMIT}
                  onChange={(atLimit) => isOwner && save({ atLimit })}
                />
                <p className="text-xs text-muted-foreground">
                  {AT_LIMIT_HELP[settings.atLimit]}
                </p>
              </div>
              {ASSISTANT_NUMBER_SETTINGS.map(({ field, ...row }) => (
                <NumberRow key={field} {...row} value={settings[field]} disabled={!isOwner} onSave={(n) => save({ [field]: n })} />
              ))}
            </SettingsInset>
          </div>
        )}
      </SettingsPanel>

      <SettingsPanel
        icon={ReceiptText}
        title="Usage"
        action={
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Previous month"
              onClick={spending.earlier}
              className="inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-28 text-center text-xs text-muted-foreground">{spending.monthLabel}</span>
            <button
              type="button"
              aria-label="Next month"
              disabled={spending.isThisMonth}
              onClick={spending.later}
              className="inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        }
      >
        {usage && (
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-baseline justify-between gap-3">
                <p className="font-heading text-2xl font-bold tracking-tight text-foreground tabular-nums">{formatMicros(total)}</p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {usage.budgetCents !== null ? `of ${formatCents(usage.budgetCents)} · ` : ""}
                  {usage.summary.turns} {usage.summary.turns === 1 ? "reply" : "replies"}
                </p>
              </div>
              <BudgetMeter spentMicros={total} budgetCents={usage.budgetCents} warnAtPercent={usage.warnAtPercent} />
              {usage.allowanceCents !== null && (
                <p className="text-xs text-muted-foreground tabular-nums">
                  Your plan includes {formatCents(usage.allowanceCents)} a month on Rooftap&apos;s key; {formatMicros(usage.serverMicros)} used.
                </p>
              )}
            </div>

            <div className="space-y-2">
              <SettingsLabel>People</SettingsLabel>
              <SettingsInset>
                {usage.members.map((m) => (
                  <MemberRow key={m.userId} member={m} isOwner={isOwner} warnAtPercent={usage.warnAtPercent} onSave={(patch) => spending.saveLimit(m.userId, patch)} />
                ))}
              </SettingsInset>
              <p className="px-1 text-xs text-muted-foreground">An allowance caps one person each month. Lookups only lets them ask but not change anything.</p>
            </div>

            <Slices label="By feature" slices={usage.summary.byFeature} />
            <Slices label="By model" slices={usage.summary.byModel} />
          </div>
        )}
      </SettingsPanel>
    </div>
  );
}

function MemberRow({
  member,
  isOwner,
  warnAtPercent,
  onSave,
}: {
  member: AssistantUsage["members"][number];
  isOwner: boolean;
  warnAtPercent: number;
  onSave: (patch: MemberLimitPatch) => void;
}) {
  return (
    <div className="space-y-2 px-3.5 py-3">
      <div className="flex items-center gap-3">
        <p className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{member.name}</p>
        <p className="shrink-0 text-sm text-foreground tabular-nums">{formatMicros(member.spentMicros)}</p>
      </div>
      <BudgetMeter spentMicros={member.spentMicros} budgetCents={member.budgetCents} warnAtPercent={warnAtPercent} />
      <div className="flex items-center gap-3">
        <MoneyInput
          value={member.budgetCents}
          placeholder="No limit"
          label={`${member.name}'s monthly allowance`}
          disabled={!isOwner}
          onSave={(monthlyBudgetCents) => onSave({ monthlyBudgetCents })}
          className="w-32"
          inputClassName="h-9"
        />
        <span className="min-w-0 flex-1 text-right text-xs text-muted-foreground">Lookups only</span>
        <Switch checked={member.readOnly} disabled={!isOwner} label={`${member.name}: lookups only`} onChange={(readOnly) => onSave({ readOnly })} />
      </div>
    </div>
  );
}
