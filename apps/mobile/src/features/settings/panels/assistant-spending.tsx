// HOUP-444: Settings > Assistant, the money side. "Spending" is the
// household's own controls (monthly budget, what happens at the limit, when
// to warn, how much each reply remembers, how long a quick ask stays open);
// "Usage" is what was spent in a month, by person (with each person's
// allowance and a lookups-only switch), by feature and by model. The meter is
// local to the budget it measures (H3). Owners change things; everyone sees.
// Web twin: apps/web/src/components/assistant-spending.tsx.
import { Pressable, View } from 'react-native';
import { ChevronLeft, ChevronRight, PiggyBank, ReceiptText } from '@homeup/ui/src/icons';
import { Input, ProgressBar, SegmentedControl, Switch, Text, cn } from '@homeup/ui';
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
  type AtLimit,
  type UsageSlice,
  SPENDING_METER_CLASS,
} from '@homeup/core';
import { assistantApi } from '@/features/assistant/assistant-api';
import { SettingsInset, SettingsLabel, SettingsPanel } from './settings-panel';

const AT_LIMIT: { value: AtLimit; label: string }[] = [
  { value: 'warn', label: 'Warn' },
  { value: 'cheap', label: 'Cheaper' },
  { value: 'stop', label: 'Stop' },
];

const TABULAR = { fontVariant: ['tabular-nums' as const] };

function BudgetMeter({ spentMicros, budgetCents, warnAtPercent }: { spentMicros: number; budgetCents: number | null; warnAtPercent: number }) {
  const meter = budgetMeter(spentMicros, budgetCents, warnAtPercent);
  if (!meter) return null;
  return <ProgressBar value={meter.percent} total={100} fillClassName={SPENDING_METER_CLASS[meter.tone]} status={meter.tone === 'ok' ? 'fine' : undefined} />;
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
    <View className="min-h-[52px] flex-row items-center gap-3 px-3.5 py-2.5">
      <View className="min-w-0 flex-1">
        <Text className="text-sm font-medium text-foreground">{title}</Text>
        <Text className="mt-0.5 text-xs text-muted-foreground">{caption}</Text>
      </View>
      <Input
        keyboardType="number-pad"
        accessibilityLabel={title}
        value={field.text}
        editable={!disabled}
        onChangeText={field.type}
        onEndEditing={field.leave}
        className="h-11 w-20 text-right"
        style={TABULAR}
      />
    </View>
  );
}

function MoneyInput({
  value,
  placeholder,
  label,
  disabled,
  onSave,
}: {
  value: number | null;
  placeholder: string;
  label: string;
  disabled: boolean;
  onSave: (cents: number | null) => void;
}) {
  const field = useMoneyField(value, onSave);
  return (
    <View className="w-28 flex-row items-center rounded-lg border border-input pl-2.5">
      <Text className="text-sm text-muted-foreground">$</Text>
      <Input
        keyboardType="decimal-pad"
        accessibilityLabel={label}
        placeholder={placeholder}
        value={field.text}
        editable={!disabled}
        onChangeText={field.type}
        onEndEditing={field.leave}
        className="h-11 flex-1 border-0 text-right"
        style={TABULAR}
      />
    </View>
  );
}

function Slices({ label, slices }: { label: string; slices: UsageSlice[] }) {
  if (slices.length === 0) return null;
  return (
    <View className="gap-2">
      <SettingsLabel>{label}</SettingsLabel>
      <SettingsInset>
        {slices.map((s) => (
          <View key={s.key} className="min-h-[44px] flex-row items-center gap-3 px-3.5 py-2">
            <View className="min-w-0 flex-1">
              <Text numberOfLines={1} className="text-sm text-foreground">
                {s.label}
              </Text>
              <Text className="text-xs text-muted-foreground" style={TABULAR}>
                {s.turns} {s.turns === 1 ? 'reply' : 'replies'} · {formatTokens(s.tokens)} tokens
              </Text>
            </View>
            <Text className="text-sm font-medium text-foreground" style={TABULAR}>
              {formatMicros(s.costMicros)}
            </Text>
          </View>
        ))}
      </SettingsInset>
    </View>
  );
}

export function AssistantSpending() {
  const spending = useAssistantSpending(assistantApi);
  const { settings, isOwner, usage, save } = spending;
  const total = usage?.summary.costMicros ?? 0;

  return (
    <View className="gap-4">
      <SettingsPanel icon={PiggyBank} title="Spending" description="A monthly budget for the whole household. With no budget there's no limit.">
        {settings && (
          <SettingsInset>
            <View className="min-h-[52px] flex-row items-center gap-3 px-3.5 py-2.5">
              <View className="min-w-0 flex-1">
                <Text className="text-sm font-medium text-foreground">Monthly budget</Text>
                <Text className="mt-0.5 text-xs text-muted-foreground">In US dollars, the currency model providers bill in.</Text>
              </View>
              <MoneyInput
                value={settings.monthlyBudgetCents}
                placeholder="None"
                label="Monthly budget"
                disabled={!isOwner}
                onSave={(monthlyBudgetCents) => save({ monthlyBudgetCents })}
              />
            </View>
            <View className="gap-2 px-3.5 py-3">
              <Text className="text-sm font-medium text-foreground">At the limit</Text>
              <SegmentedControl<AtLimit>
                accessibilityLabel="At the limit"
                value={settings.atLimit}
                options={AT_LIMIT}
                onChange={(atLimit) => {
                  if (isOwner) save({ atLimit });
                }}
              />
              <Text className="text-xs text-muted-foreground">
                {AT_LIMIT_HELP[settings.atLimit]}
              </Text>
            </View>
            {ASSISTANT_NUMBER_SETTINGS.map(({ field, ...row }) => (
              <NumberRow key={field} {...row} value={settings[field]} disabled={!isOwner} onSave={(n) => save({ [field]: n })} />
            ))}
          </SettingsInset>
        )}
      </SettingsPanel>

      <SettingsPanel
        icon={ReceiptText}
        title="Usage"
        action={
          <View className="flex-row items-center">
            <Pressable
              onPress={spending.earlier}
              accessibilityRole="button"
              accessibilityLabel="Previous month"
              className="size-11 items-center justify-center"
            >
              <ChevronLeft size={16} className="text-muted-foreground" />
            </Pressable>
            <Text className="text-xs text-muted-foreground">{spending.monthLabel}</Text>
            <Pressable
              onPress={spending.later}
              disabled={spending.isThisMonth}
              accessibilityRole="button"
              accessibilityLabel="Next month"
              className={cn('size-11 items-center justify-center', spending.isThisMonth && 'opacity-30')}
            >
              <ChevronRight size={16} className="text-muted-foreground" />
            </Pressable>
          </View>
        }
      >
        {usage && (
          <View className="gap-4">
            <View className="gap-2">
              <View className="flex-row items-baseline justify-between gap-3">
                <Text className="text-title font-semibold text-foreground" style={TABULAR}>
                  {formatMicros(total)}
                </Text>
                <Text className="text-xs text-muted-foreground" style={TABULAR}>
                  {usage.budgetCents !== null ? `of ${formatCents(usage.budgetCents)} · ` : ''}
                  {usage.summary.turns} {usage.summary.turns === 1 ? 'reply' : 'replies'}
                </Text>
              </View>
              <BudgetMeter spentMicros={total} budgetCents={usage.budgetCents} warnAtPercent={usage.warnAtPercent} />
              {usage.allowanceCents !== null && (
                <Text className="text-xs text-muted-foreground" style={TABULAR}>
                  Your plan includes {formatCents(usage.allowanceCents)} a month on Rooftap&apos;s key; {formatMicros(usage.serverMicros)} used.
                </Text>
              )}
            </View>

            <View className="gap-2">
              <SettingsLabel>People</SettingsLabel>
              <SettingsInset>
                {usage.members.map((m) => (
                  <View key={m.userId} className="gap-2 px-3.5 py-3">
                    <View className="flex-row items-center gap-3">
                      <Text numberOfLines={1} className="min-w-0 flex-1 text-sm font-medium text-foreground">
                        {m.name}
                      </Text>
                      <Text className="text-sm text-foreground" style={TABULAR}>
                        {formatMicros(m.spentMicros)}
                      </Text>
                    </View>
                    <BudgetMeter spentMicros={m.spentMicros} budgetCents={m.budgetCents} warnAtPercent={usage.warnAtPercent} />
                    <View className="flex-row items-center gap-3">
                      <MoneyInput
                        value={m.budgetCents}
                        placeholder="No limit"
                        label={`${m.name}'s monthly allowance`}
                        disabled={!isOwner}
                        onSave={(monthlyBudgetCents) => spending.saveLimit(m.userId, { monthlyBudgetCents })}
                      />
                      <Text className="min-w-0 flex-1 text-right text-xs text-muted-foreground">Lookups only</Text>
                      <Switch
                        checked={m.readOnly}
                        disabled={!isOwner}
                        label={`${m.name}: lookups only`}
                        onChange={(readOnly) => spending.saveLimit(m.userId, { readOnly })}
                      />
                    </View>
                  </View>
                ))}
              </SettingsInset>
              <Text className="px-1 text-xs text-muted-foreground">
                An allowance caps one person each month. Lookups only lets them ask but not change anything.
              </Text>
            </View>

            <Slices label="By feature" slices={usage.summary.byFeature} />
            <Slices label="By model" slices={usage.summary.byModel} />
          </View>
        )}
      </SettingsPanel>
    </View>
  );
}
