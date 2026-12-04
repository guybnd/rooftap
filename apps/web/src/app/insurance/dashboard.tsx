'use client';

// Insurance dashboard parts (Guy's pick 2026-12-04, "Analyst desk" with the
// cover map): headline numbers, each month's outgoings, the 12-month
// timeline, the cover map, where the money goes and the policy table. Every
// number comes from core (packages/core/src/modules/insurance/dashboard.ts);
// these only draw it. Charts are neutral ink (Hearth H2: the section hue stays
// in tiles and the glow); status hues only on small numbers.
// Native twin: apps/mobile/src/features/insurance/dashboard.tsx.
import { useState, type ReactNode } from 'react';
import { Plus } from 'lucide-react';
import {
  coverSummary,
  formatMoneyIn,
  moneyList,
  percentLabel,
  policyTable,
  type CoverMap,
  type InsuranceApi,
  type InsuranceKind,
  type InsurancePolicy,
  type PolicySortKey,
} from '@homeup/core';
import { cn } from '@/lib/utils';

function Panel({ title, aside, children, className }: { title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section aria-label={title} className={cn('rounded-2xl bg-card p-4', className)}>
      <div className="mb-3 flex items-baseline gap-2">
        <h2 className="font-heading text-base font-semibold">{title}</h2>
        {aside && <span className="ml-auto text-xs text-muted-foreground">{aside}</span>}
      </div>
      {children}
    </section>
  );
}

function Kpi({ label, value, sub, caption, tone, className, children }: { label: string; value: string; sub?: string | null; caption?: ReactNode; tone?: 'up' | 'down'; className?: string; children?: ReactNode }) {
  return (
    <div className={cn('rounded-2xl bg-card px-4 py-3', className)}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn('font-heading text-xl font-semibold tabular-nums', tone === 'up' && 'text-warning', tone === 'down' && 'text-success')}>
        {value}
        {sub && <span className="ml-1 text-xs font-medium text-muted-foreground">{sub}</span>}
      </p>
      {caption && <p className="text-xs text-muted-foreground">{caption}</p>}
      {children}
    </div>
  );
}

/** Five headline numbers: per month, price change, worst-case excess, cover, what quotes would save. */
export function KpiStrip({ api, map }: { api: InsuranceApi; map: CoverMap }) {
  const { perMonth, priceChange, excess, excessPolicies, couldSave, cheaperQuotes } = api.kpis;
  const [month, ...otherMonth] = perMonth;
  const [save, ...otherSave] = couldSave;
  const [ex, ...otherEx] = excess;
  const cover = coverSummary(map);
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
      <Kpi label="Per month" value={month ? formatMoneyIn(month.cents, month.currency) : 'None'} sub={moneyList(otherMonth)} caption="on average" />
      <Kpi
        label="Price change"
        value={priceChange ? percentLabel(priceChange.percent) : 'None yet'}
        tone={priceChange && priceChange.percent > 0 ? 'up' : priceChange && priceChange.percent < 0 ? 'down' : undefined}
        caption={priceChange ? `from ${priceChange.letters === 1 ? '1 renewal letter' : `${priceChange.letters} renewal letters`}` : 'add the price from a renewal letter'}
      />
      <Kpi label="Excess if all claim" value={ex ? formatMoneyIn(ex.cents, ex.currency) : 'None set'} sub={moneyList(otherEx)} caption={excessPolicies ? `across ${excessPolicies === 1 ? '1 policy' : `${excessPolicies} policies`}` : 'add excesses to see it'} />
      <Kpi
        label="Could save"
        value={save ? formatMoneyIn(save.cents, save.currency) : 'None yet'}
        sub={save ? (otherSave.length ? `/yr · ${moneyList(otherSave)}` : '/yr') : null}
        tone={save ? 'down' : undefined}
        caption={cheaperQuotes ? `${cheaperQuotes === 1 ? '1 cheaper quote' : `${cheaperQuotes} cheaper quotes`}` : 'log quotes when you compare'}
      />
      <Kpi label="Cover" value={cover.value} caption={cover.caption} className="col-span-2 md:col-span-1">
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" role="meter" aria-valuemin={0} aria-valuemax={map.total} aria-valuenow={map.filled} aria-label="Cover filled">
          <div className="h-full rounded-full bg-foreground" style={{ width: `${map.total ? (map.filled / map.total) * 100 : 0}%` }} />
        </div>
      </Kpi>
    </div>
  );
}

/** What leaves the household's account each month for the next 12. */
export function OutgoingsCard({ api }: { api: InsuranceApi }) {
  const { months, usualCents, peakCents } = api.outgoings;
  const home = api.home;
  return (
    <Panel title="What leaves each month" aside={home}>
      <div className="grid h-32 grid-cols-12 items-end gap-1.5" role="list">
        {months.map((m) => {
          const h = peakCents ? Math.max(4, Math.round((m.cents / peakCents) * 96)) : 4;
          const spike = m.cents > usualCents;
          return (
            <div key={m.month} role="listitem" aria-label={`${m.name}: ${formatMoneyIn(m.cents, home)}`} className="flex flex-col items-center justify-end gap-1">
              {spike && <span className="text-[10px] font-semibold tabular-nums">{formatMoneyIn(m.cents, home).replace(/\.\d+$/, '')}</span>}
              <span className={cn('w-full rounded-[4px]', m.next ? 'bg-foreground' : spike ? 'bg-foreground/55' : 'bg-foreground/20')} style={{ height: h }} />
              <span className={cn('text-[10px] text-muted-foreground', m.next && 'font-semibold text-foreground')}>{m.initial}</span>
            </div>
          );
        })}
      </div>
      <p className="mt-3 flex justify-between text-xs text-muted-foreground">
        <span>Usual month</span>
        <span className="font-semibold tabular-nums text-foreground">{formatMoneyIn(usualCents, home)}</span>
      </p>
    </Panel>
  );
}

/** Each policy's term across the next 12 months, its renewal marked. */
export function TimelineCard({ api, onOpen }: { api: InsuranceApi; onOpen: (p: InsurancePolicy) => void }) {
  if (!api.timeline.length) return null;
  const letters = api.outgoings.months.map((m) => m.initial);
  return (
    <Panel title="Next 12 months" aside="term and renewal">
      <div className="grid grid-cols-[7.5rem_1fr] gap-x-2 gap-y-1.5 text-xs">
        <span />
        <div className="grid grid-cols-12 text-center text-[10px] text-muted-foreground">
          {letters.map((l, i) => (
            <span key={i}>{l}</span>
          ))}
        </div>
        {api.timeline.map((r) => (
          <button key={r.policy.id} type="button" onClick={() => onOpen(r.policy)} className="contents text-left" aria-label={`${r.policy.title}: ${r.label}`}>
            <span className="truncate py-0.5">{r.policy.title}</span>
            <span className="relative my-0.5 h-4 rounded-[5px] bg-muted">
              <span className="absolute inset-y-0 left-0 rounded-[5px] bg-foreground/20" style={{ width: `${r.endPct}%` }} />
              {r.markPct != null && <span className={cn('absolute -inset-y-0.5 w-[3px] rounded-sm', r.next ? 'bg-foreground' : 'bg-foreground/60')} style={{ left: `${r.markPct}%` }} />}
              <span
                className="absolute top-0 whitespace-nowrap text-[10px] font-medium leading-4"
                style={r.markPct != null && r.markPct > 78 ? { right: `${100 - r.markPct + 1.5}%` } : { left: `${(r.markPct ?? 40) + 1.5}%` }}
              >
                {r.label}
              </span>
            </span>
          </button>
        ))}
      </div>
    </Panel>
  );
}

const CELL_CLASS = {
  on: 'bg-foreground/[0.08] text-foreground',
  check: 'bg-warning/15 text-warning',
  ending: 'bg-muted/60 text-muted-foreground',
  gap: 'border border-dashed border-border text-primary',
  none: '',
} as const;

/** People and places against what can go wrong; a gap adds that cover. */
export function CoverMapCard({ map, onOpen, onAdd }: { map: CoverMap; onOpen: (p: InsurancePolicy) => void; onAdd: (kind: InsuranceKind) => void }) {
  const gaps = map.total - map.filled;
  return (
    <Panel title="Cover map" aside={gaps ? `${gaps === 1 ? '1 gap' : `${gaps} gaps`}` : 'no gaps'}>
      <div className="space-y-4">
        {map.sections.map((section) => (
          <table key={section.title} className="w-full table-fixed border-separate border-spacing-1 text-xs">
            <thead>
              <tr>
                <th scope="col" className="w-24 text-left text-xs font-medium text-muted-foreground">
                  {section.title}
                </th>
                {section.columns.map((c) => (
                  <th key={c.id} scope="col" className="font-medium text-muted-foreground">
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {section.rows.map((r) => (
                <tr key={r.key}>
                  <th scope="row" className="pr-2 text-left align-middle">
                    <span className="block truncate font-semibold">{r.label}</span>
                    {r.sub && <span className="block truncate text-[11px] font-normal text-muted-foreground">{r.sub}</span>}
                  </th>
                  {r.cells.map((cell) => {
                    const column = section.columns.find((c) => c.id === cell.column)!;
                    if (cell.state === 'none') return <td key={cell.column} />;
                    if (cell.state === 'gap')
                      return (
                        <td key={cell.column} className="h-11 p-0">
                          <button type="button" onClick={() => onAdd(column.addKind)} aria-label={`Add ${column.label.toLowerCase()} cover for ${r.label}`} className={cn('flex h-full w-full items-center justify-center gap-0.5 rounded-lg font-semibold hover:bg-muted', CELL_CLASS.gap)}>
                            <Plus className="size-3" />
                            Add
                          </button>
                        </td>
                      );
                    return (
                      <td key={cell.column} className="h-11 p-0">
                        <button
                          type="button"
                          onClick={() => onOpen(cell.policies[0])}
                          aria-label={`${r.label}, ${column.label}: ${cell.label}`}
                          className={cn('flex h-full w-full flex-col items-center justify-center rounded-lg px-1 font-semibold leading-tight hover:opacity-80', CELL_CLASS[cell.state])}
                        >
                          <span className="max-w-full truncate">{cell.label}</span>
                          {cell.state !== 'on' && <span className="text-[10px] font-medium">{cell.state === 'check' ? 'to check' : 'ending'}</span>}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        ))}
      </div>
    </Panel>
  );
}

/** A year of premiums per kind of cover, per currency. */
export function SpendCard({ api }: { api: InsuranceApi }) {
  if (!api.spend.length) return null;
  return (
    <Panel title="Where it goes" aside="a year">
      <div className="space-y-2">
        {api.spend.flatMap((g) =>
          g.kinds.map((k) => (
            <div key={`${g.currency}-${k.kind}`} className="grid grid-cols-[9rem_1fr_5.5rem] items-center gap-2 text-xs">
              <span className="truncate text-muted-foreground">{k.label}</span>
              <span className="h-2 overflow-hidden rounded-full bg-muted">
                <span className="block h-full rounded-full bg-foreground/70" style={{ width: `${g.peakCents ? (k.cents / g.peakCents) * 100 : 0}%` }} />
              </span>
              <span className="text-right font-semibold tabular-nums">{formatMoneyIn(k.cents, g.currency)}</span>
            </div>
          )),
        )}
      </div>
    </Panel>
  );
}

const COLUMNS: { key: PolicySortKey | null; label: string; right?: boolean }[] = [
  { key: 'title', label: 'Policy' },
  { key: null, label: 'Covers' },
  { key: 'yearly', label: 'A year', right: true },
  { key: 'change', label: 'Change', right: true },
  { key: 'excess', label: 'Excess', right: true },
  { key: null, label: 'Best quote', right: true },
  { key: 'renews', label: 'Renews' },
];

/** Every held policy in one table, per currency with subtotals; sorts by any column. */
export function PolicyTable({ api, region, nameOf, onOpen }: { api: InsuranceApi; region?: string | null; nameOf: (userId: string) => string; onOpen: (p: InsurancePolicy) => void }) {
  const [sort, setSort] = useState<PolicySortKey>('renews');
  const groups = policyTable(api.rows, api.home, sort, region);
  if (!groups.length) return null;
  return (
    <Panel title="Policies" aside="tap a heading to sort">
      <div className="-mx-4 overflow-x-auto">
        <table className="w-full min-w-[44rem] border-collapse text-sm tabular-nums">
          <thead>
            <tr className="border-b border-border">
              {COLUMNS.map((c) => (
                <th key={c.label} scope="col" className={cn('px-4 py-2 text-xs font-medium text-muted-foreground', c.right ? 'text-right' : 'text-left')}>
                  {c.key ? (
                    <button type="button" onClick={() => setSort(c.key!)} className={cn('hover:text-foreground', sort === c.key && 'text-foreground')} aria-pressed={sort === c.key}>
                      {c.label}
                    </button>
                  ) : (
                    c.label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          {groups.map((g) => (
            <tbody key={g.currency}>
              {g.rows.map((r) => {
                const p = r.policy;
                const who = p.covered_user_ids?.length ? p.covered_user_ids.map(nameOf).join(', ') : r.personal ? 'Everyone' : r.kindLabel;
                return (
                  <tr key={p.id} className="cursor-pointer border-t border-border hover:bg-muted/50" onClick={() => onOpen(p)}>
                    <td className="px-4 py-2">
                      <span className="font-medium">{p.title}</span>
                      {p.status === 'to_check' && <span className="ml-2 rounded-full bg-warning/15 px-2 text-xs font-medium text-warning">To check</span>}
                      {p.status === 'cancelling' && <span className="ml-2 rounded-full bg-muted px-2 text-xs font-medium text-muted-foreground">Cancelling</span>}
                      <span className="block text-xs text-muted-foreground">{[p.provider, p.required_by ? `${p.required_by} requires it` : null].filter(Boolean).join(' · ')}</span>
                    </td>
                    <td className="px-4 py-2 text-xs">{who}</td>
                    <td className="px-4 py-2 text-right">{formatMoneyIn(r.yearlyCents, r.currency)}</td>
                    <td className={cn('px-4 py-2 text-right text-xs', r.changePercent && r.changePercent > 0 && 'text-warning', r.changePercent && r.changePercent < 0 && 'text-success')}>
                      {r.changePercent == null ? '' : percentLabel(r.changePercent)}
                    </td>
                    <td className="px-4 py-2 text-right">{r.excessCents ? formatMoneyIn(r.excessCents, r.currency) : ''}</td>
                    <td className="px-4 py-2 text-right text-success">{r.bestQuote ? formatMoneyIn(r.bestQuote.yearlyCents, r.currency) : ''}</td>
                    <td className={cn('px-4 py-2 text-xs', r.days != null && r.days <= 60 && 'font-semibold')}>{r.renewsLabel}</td>
                  </tr>
                );
              })}
              <tr className="border-t border-border bg-muted/60 text-xs font-semibold">
                <td className="px-4 py-2">{g.label}</td>
                <td />
                <td className="px-4 py-2 text-right">{formatMoneyIn(g.yearlyCents, g.currency)}</td>
                <td />
                <td className="px-4 py-2 text-right">{g.excessCents ? formatMoneyIn(g.excessCents, g.currency) : ''}</td>
                <td className="px-4 py-2 text-right">{g.savingCents ? `save ${formatMoneyIn(g.savingCents, g.currency)}` : ''}</td>
                <td />
              </tr>
            </tbody>
          ))}
        </table>
      </div>
    </Panel>
  );
}
