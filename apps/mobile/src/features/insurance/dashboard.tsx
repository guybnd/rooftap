// Insurance dashboard parts (Guy's pick 2026-12-04, "Analyst desk" with the
// cover map and more charts on the phone): headline numbers, each month's
// outgoings, the cover map, the 12-month timeline and where the money goes.
// Every number comes from core (packages/core/src/modules/insurance/
// dashboard.ts); these only draw it. Charts are neutral ink (Hearth H2);
// status hues only on small numbers.
// Web twin: apps/web/src/app/insurance/dashboard.tsx.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { Plus } from '@homeup/ui/src/icons';
import { Text, cn, StatTile, MeterTrack, CardBox, usePopChart, useMeterFill, memoRow } from '@homeup/ui';
import {
  coverSummary,
  formatMoneyIn,
  moneyList,
  percentLabel,
  type CoverMap,
  type InsuranceApi,
  type InsuranceKind,
  type InsurancePolicy,
} from '@homeup/core';

function Panel({ title, aside, children }: { title: string; aside?: string | null; children: React.ReactNode }) {
  return (
    <CardBox className="rounded-2xl bg-card p-4" accessibilityLabel={title}>
      <View className="mb-3 flex-row items-baseline gap-2">
        <Text className="font-heading text-base font-semibold text-foreground">{title}</Text>
        {aside ? <Text className="ml-auto text-xs text-muted-foreground">{aside}</Text> : null}
      </View>
      {children}
    </CardBox>
  );
}


/** Four headline numbers and the cover meter, two to a row. */
// Pop: the timeline rows are chunky outlined bars.
const POP_TIMELINE = { height: 18, borderRadius: 6 } as const;

export function KpiGrid({ api, map }: { api: InsuranceApi; map: CoverMap }) {
  const meterFill = useMeterFill();
  const { perMonth, priceChange, excess, excessPolicies, couldSave, cheaperQuotes } = api.kpis;
  const [month, ...otherMonth] = perMonth;
  const [save, ...otherSave] = couldSave;
  const [ex, ...otherEx] = excess;
  const cover = coverSummary(map);
  return (
    <View className="flex-row flex-wrap gap-3">
      <StatTile label="Per month" value={month ? formatMoneyIn(month.cents, month.currency) : 'None'} sub={moneyList(otherMonth)} />
      {priceChange && (
        <StatTile
        label="Price change"
        value={priceChange ? percentLabel(priceChange.percent) : 'None yet'}
        tone={priceChange && priceChange.percent > 0 ? 'up' : priceChange && priceChange.percent < 0 ? 'down' : undefined}
        caption={priceChange ? `from ${priceChange.letters === 1 ? '1 renewal letter' : `${priceChange.letters} renewal letters`}` : 'add a renewal letter price'}
      />
      )}
      {ex && (
        <StatTile label="Excess if all claim" value={ex ? formatMoneyIn(ex.cents, ex.currency) : 'None set'} sub={moneyList(otherEx)} caption={excessPolicies ? `across ${excessPolicies === 1 ? '1 policy' : `${excessPolicies} policies`}` : null} />
      )}
      {save && (
        <StatTile
        label="Could save"
        value={save ? formatMoneyIn(save.cents, save.currency) : 'None yet'}
        sub={otherSave.length ? moneyList(otherSave) : null}
        tone={save ? 'down' : undefined}
        caption={cheaperQuotes ? `a year, ${cheaperQuotes === 1 ? '1 cheaper quote' : `${cheaperQuotes} cheaper quotes`}` : 'log quotes when you compare'}
      />
      )}
      <CardBox className="w-full rounded-2xl bg-card px-3.5 py-3">
        <View className="flex-row items-baseline gap-2">
          <Text className="text-xs text-muted-foreground">Cover</Text>
          <Text className="font-heading text-lg font-semibold tabular-nums text-foreground">{cover.value}</Text>
          <Text numberOfLines={1} className="ml-auto shrink text-xs text-muted-foreground">
            {cover.caption}
          </Text>
        </View>
        <MeterTrack className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" accessibilityLabel={`Cover filled: ${cover.value}`}>
          <View className="h-full rounded-full bg-foreground" style={[{ width: `${map.total ? (map.filled / map.total) * 100 : 0}%` }, meterFill]} />
        </MeterTrack>
      </CardBox>
    </View>
  );
}

/** Draws again only when what it shows changes (ui memoRow), not on every render of the screen around it. */
export const OutgoingsCard = memoRow(OutgoingsCardView);

/** What leaves the household's account each month for the next 12. */
function OutgoingsCardView({ api }: { api: InsuranceApi }) {
  const { months, usualCents, peakCents } = api.outgoings;
  const home = api.home;
  const chart = usePopChart();
  return (
    <Panel title="What leaves each month" aside={home}>
      <View className="h-28 flex-row items-end gap-1">
        {months.map((m) => {
          const h = peakCents ? Math.max(4, Math.round((m.cents / peakCents) * 80)) : 4;
          const spike = m.cents > usualCents;
          return (
            <View key={m.month} className="flex-1 items-center justify-end gap-1" accessible accessibilityLabel={`${m.name}: ${formatMoneyIn(m.cents, home)}`}>
              <View
                className={cn('w-full rounded-[4px]', m.next ? 'bg-foreground' : spike ? 'bg-foreground/55' : 'bg-foreground/20')}
                style={[{ height: h }, chart?.column(m.next ? chart.accent : spike ? chart.strong : chart.soft)]}
              />
              <Text className={cn('text-[10px] text-muted-foreground', m.next && 'font-semibold text-foreground')}>{m.initial}</Text>
            </View>
          );
        })}
      </View>
      <View className="mt-3 flex-row justify-between">
        <Text className="text-xs text-muted-foreground">Usual month</Text>
        <Text className="text-xs font-semibold tabular-nums text-foreground">{formatMoneyIn(usualCents, home)}</Text>
      </View>
      {months.some((m) => m.cents > usualCents) ? (
        <View className="mt-1 flex-row flex-wrap justify-between gap-x-3">
          {months
            .filter((m) => m.cents > usualCents)
            .map((m) => (
              <Text key={m.month} className={cn('text-xs tabular-nums text-muted-foreground', m.next && 'font-semibold text-foreground')}>
                {`${m.name} ${formatMoneyIn(m.cents, home)}`}
              </Text>
            ))}
        </View>
      ) : null}
    </Panel>
  );
}

const CELL_CLASS = {
  on: 'bg-foreground/[0.08]',
  check: 'bg-warning/15',
  ending: 'bg-muted/60',
  gap: 'border border-dashed border-border',
  none: '',
} as const;

/** Draws again only when what it shows changes (ui memoRow), not on every render of the screen around it. */
export const CoverMapCard = memoRow(CoverMapCardView);

/** People and places against what can go wrong, as two small grids; a gap adds that cover. */
function CoverMapCardView({ map, onOpen, onAdd }: { map: CoverMap; onOpen: (p: InsurancePolicy) => void; onAdd: (kind: InsuranceKind) => void }) {
  const gaps = map.total - map.filled;
  return (
    <Panel title="Cover map" aside={gaps ? `${gaps === 1 ? '1 gap' : `${gaps} gaps`}` : 'no gaps'}>
      <View className="gap-4">
        {map.sections.map((section) => (
          <View key={section.title} className="gap-1">
            <View className="flex-row gap-1">
              <Text className="w-20 text-[11px] text-muted-foreground">{section.title}</Text>
              {section.columns.map((c) => (
                <Text key={c.id} numberOfLines={1} className="flex-1 text-center text-[11px] text-muted-foreground">
                  {c.label}
                </Text>
              ))}
            </View>
            {section.rows.map((r) => (
              <View key={r.key} className="flex-row gap-1">
                <View className="h-11 w-20 justify-center pr-1">
                  <Text numberOfLines={1} className="text-xs font-semibold text-foreground">
                    {r.label}
                  </Text>
                  {r.sub ? (
                    <Text numberOfLines={1} className="text-[10px] text-muted-foreground">
                      {r.sub}
                    </Text>
                  ) : null}
                </View>
                {r.cells.map((cell) => {
                  const column = section.columns.find((c) => c.id === cell.column)!;
                  if (cell.state === 'none') return <View key={cell.column} className="h-11 flex-1" />;
                  if (cell.state === 'gap')
                    return (
                      <Pressable
                        key={cell.column}
                        accessibilityRole="button"
                        accessibilityLabel={`Add ${column.label.toLowerCase()} cover for ${r.label}`}
                        onPress={() => onAdd(column.addKind)}
                        className={cn('h-11 flex-1 flex-row items-center justify-center gap-0.5 rounded-lg', CELL_CLASS.gap)}
                      >
                        <Plus size={11} className="text-primary" />
                        <Text className="text-[11px] font-semibold text-primary">Add</Text>
                      </Pressable>
                    );
                  return (
                    <Pressable
                      key={cell.column}
                      accessibilityRole="button"
                      accessibilityLabel={`${r.label}, ${column.label}: ${cell.label}`}
                      onPress={() => onOpen(cell.policies[0])}
                      className={cn('h-11 flex-1 items-center justify-center rounded-lg px-1', CELL_CLASS[cell.state])}
                    >
                      <Text numberOfLines={1} className={cn('text-[11px] font-semibold text-foreground', cell.state === 'check' && 'text-warning', cell.state === 'ending' && 'text-muted-foreground')}>
                        {/* Phone cells are narrow: the insurer's first word ("Bluegum"); the full name is in the label and on the card. */}
                        {cell.label?.split(/\s+/)[0]}
                      </Text>
                      {cell.state !== 'on' ? <Text className={cn('text-[10px]', cell.state === 'check' ? 'text-warning' : 'text-muted-foreground')}>{cell.state === 'check' ? 'to check' : 'ending'}</Text> : null}
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
        ))}
      </View>
    </Panel>
  );
}

/** Draws again only when what it shows changes (ui memoRow), not on every render of the screen around it. */
export const TimelineCard = memoRow(TimelineCardView);

/** Each policy's term across the next 12 months, its renewal marked. */
function TimelineCardView({ api, onOpen }: { api: InsuranceApi; onOpen: (p: InsurancePolicy) => void }) {
  const chart = usePopChart();
  if (!api.timeline.length) return null;
  return (
    <Panel title="Next 12 months" aside="term and renewal">
      <View className="flex-row">
        <View className="w-[76px]" />
        <View className="flex-1 flex-row">
          {api.outgoings.months.map((m) => (
            <Text key={m.month} className="flex-1 text-center text-[10px] text-muted-foreground">
              {m.initial}
            </Text>
          ))}
        </View>
      </View>
      <View className="mt-1 gap-1.5">
        {api.timeline.map((r) => (
          <Pressable key={r.policy.id} accessibilityRole="button" accessibilityLabel={`${r.policy.title}: ${r.label}`} onPress={() => onOpen(r.policy)} className="flex-row items-center">
            <Text numberOfLines={1} className="w-[76px] pr-1 text-xs text-foreground">
              {r.policy.title}
            </Text>
            <View className="flex-1">
            <MeterTrack className="h-4 flex-1 rounded-[5px] bg-muted" style={chart ? POP_TIMELINE : undefined}>
              <View className="absolute inset-y-0 left-0 rounded-[5px] bg-foreground/20" style={[{ width: `${r.endPct}%` }, chart && { backgroundColor: r.next ? chart.accent : chart.soft, borderRadius: 0, borderRightWidth: 2, borderColor: chart.ink }]} />
              {r.markPct != null ? <View className={cn('absolute -bottom-0.5 -top-0.5 w-[3px] rounded-sm', r.next ? 'bg-foreground' : 'bg-foreground/60')} style={{ left: `${r.markPct}%` }} /> : null}
              {!chart && (
                <Text
                  numberOfLines={1}
                  className="absolute top-0 text-[10px] font-medium leading-4 text-foreground"
                  style={r.markPct != null && r.markPct > 70 ? { right: `${100 - r.markPct + 2}%` } : { left: `${(r.markPct ?? 40) + 2}%` }}
                >
                  {r.label}
                </Text>
              )}
            </MeterTrack>
            {/* Pop: the hatched bar would clip and hide the date, so it sits under the bar. */}
            {chart && (
              <Text
                numberOfLines={1}
                className="mt-0.5 text-[10px] font-semibold text-foreground"
                style={r.markPct != null && r.markPct > 60 ? { alignSelf: 'flex-end' } : { marginLeft: `${Math.max(0, (r.markPct ?? 0) - 2)}%` }}
              >
                {r.label}
              </Text>
            )}
            </View>
          </Pressable>
        ))}
      </View>
    </Panel>
  );
}

/** Draws again only when what it shows changes (ui memoRow), not on every render of the screen around it. */
export const SpendCard = memoRow(SpendCardView);

/** A year of premiums per kind of cover, per currency. */
function SpendCardView({ api }: { api: InsuranceApi }) {
  const meterFill = useMeterFill();
  if (!api.spend.length) return null;
  return (
    <Panel title="Where it goes" aside="a year">
      <View className="gap-2">
        {api.spend.flatMap((g) =>
          g.kinds.map((k) => (
            <View key={`${g.currency}-${k.kind}`} className="flex-row items-center gap-2">
              <Text numberOfLines={1} className="w-24 text-xs text-muted-foreground">
                {k.label}
              </Text>
              <MeterTrack className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                <View className="h-full rounded-full bg-foreground/70" style={[{ width: `${g.peakCents ? (k.cents / g.peakCents) * 100 : 0}%` }, meterFill]} />
              </MeterTrack>
              <Text className="w-20 text-right text-xs font-semibold tabular-nums text-foreground">{formatMoneyIn(k.cents, g.currency)}</Text>
            </View>
          )),
        )}
      </View>
    </Panel>
  );
}
