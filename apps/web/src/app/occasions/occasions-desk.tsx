'use client';

// Occasions as a year and a party of people (Guy's pick 2026-12-04, option
// B): four headline numbers, the year as a ribbon, and a card per person. The
// maths is core occasions-dashboard.ts. Marks are neutral ink; the next one is
// drawn larger, not in a status hue (Hearth H2).
// Phone twin: apps/mobile/src/features/occasions/occasions-desk.tsx.
import { formatMoney, inDaysLabel, monthShort, type OccasionsKpis, type PersonCard, type RibbonMark } from '@homeup/core';
import { StatTile } from '@/components/ui/stat-tile';
import { cn } from '@/lib/utils';

const MICRO = 'px-1 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground';

/** Pop (Guy's pick A, Dec 7): stat tiles filled in soft colours. */
const OCC_FILL = { cherry: '#FFBDC2', sun: '#FCEA7F', mint: '#ABF0D2', sky: '#B5E2FF' } as const;

export function OccasionsKpiStrip({ kpis, nameOf }: { kpis: OccasionsKpis; nameOf: (o: OccasionsKpis['noGift'][number]) => string }) {
  const { soon, thisMonth, spentCents, budgetCents, noGift, openWishes } = kpis;
  const over = budgetCents != null && spentCents > budgetCents;
  return (
    <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
      {soon > 0 && <StatTile fill={OCC_FILL.cherry} label="Next 60 days" value={String(soon)} caption={`${thisMonth} in the next 30 days`} />}
      {(spentCents > 0 || budgetCents != null) && (
        <StatTile fill={OCC_FILL.sun} label="Gifts this month" value={formatMoney(spentCents)} tone={over ? 'up' : undefined} caption={budgetCents != null ? `of ${formatMoney(budgetCents)} budget` : 'no budget set'}>
        {budgetCents ? (
          <span className="mt-1.5 block h-[3px] overflow-hidden rounded-full bg-foreground/10">
            <span className={cn('block h-full rounded-full', over ? 'bg-warning' : 'bg-foreground/55')} style={{ width: `${Math.min(100, (spentCents / budgetCents) * 100)}%` }} />
          </span>
        ) : null}
      </StatTile>
      )}
      {noGift.length > 0 && <StatTile fill={OCC_FILL.mint} label="Still no gift" value={String(noGift.length)} caption={noGift.slice(0, 3).map(nameOf).join(', ')} />}
      {openWishes > 0 && <StatTile fill={OCC_FILL.sky} label="Wishlist items" value={String(openWishes)} caption="nobody has taken yet" />}
    </div>
  );
}

/** The next 12 months as a line, every occasion on its day. */
export function OccasionsRibbon({ marks, months, labelOf, onOpen }: { marks: RibbonMark[]; months: number[]; labelOf: (m: RibbonMark) => string; onOpen: (m: RibbonMark) => void }) {
  return (
    <section className="space-y-1.5">
      <p className={MICRO}>The year</p>
      <div className="rounded-2xl bg-card px-4 pb-3 pt-8 shadow-[var(--card-shadow)]">
        <div className="relative h-6">
          <span className="absolute inset-x-0 top-1/2 h-px bg-border" />
          {marks.map((m) => (
            <button
              key={m.occasion.id}
              type="button"
              onClick={() => onOpen(m)}
              title={labelOf(m)}
              aria-label={labelOf(m)}
              className="group absolute top-1/2 -translate-x-1/2 -translate-y-1/2 p-1.5"
              style={{ left: `${m.at * 100}%` }}
            >
              <span className={cn('block rounded-full bg-foreground', m.next ? 'size-3' : 'size-2 opacity-60 group-hover:opacity-100')} />
              {m.named && (
                <span className={cn('absolute bottom-full left-1/2 -translate-x-1/2 whitespace-nowrap text-[11px]', m.next ? 'font-semibold text-foreground' : 'text-muted-foreground')}>
                  {labelOf(m)}
                </span>
              )}
            </button>
          ))}
        </div>
        <div className="mt-1 grid grid-cols-12 text-[11px] text-muted-foreground">
          {months.map((mo) => (
            <span key={mo}>{monthShort(mo)}</span>
          ))}
        </div>
      </div>
    </section>
  );
}

const GIFT_WORD = { bought: 'bought', booked: 'booked', watching: 'watching', idea: 'idea' } as const;

export function PeopleCards({ people, onOpen, className }: { people: PersonCard[]; onOpen: (p: PersonCard) => void; className?: string }) {
  if (people.length === 0) return null;
  return (
    <section className={cn('space-y-1.5', className)}>
      <p className={MICRO}>People</p>
      <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
        {people.map((p) => {
          return (
            <button key={p.key} type="button" data-person-card onClick={() => onOpen(p)} className="flex min-w-0 flex-col justify-start gap-2 rounded-2xl bg-card px-4 py-3 text-left shadow-[var(--card-shadow)] hover:bg-muted/40">
              <span className="block">
                <span className="block truncate font-heading text-base font-semibold text-foreground">{p.name}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {p.occasion.kind === 'holiday' || p.occasion.kind === 'other' ? p.occasion.title : p.occasion.kind === 'birthday' ? 'Birthday' : 'Anniversary'}, {inDaysLabel(p.days)}
                </span>
              </span>
              {!p.own && (
                <span className="block">
                  <span className="flex justify-between text-xs">
                    <span className="text-muted-foreground">Budget</span>
                    <span className="font-medium tabular-nums text-foreground">{p.budgetCents != null ? `${formatMoney(p.spentCents)} of ${formatMoney(p.budgetCents)}` : 'not set'}</span>
                  </span>
                  {p.budgetCents ? (
                    <span className="mt-1 block h-[3px] overflow-hidden rounded-full bg-foreground/10">
                      <span className={cn('block h-full rounded-full', p.spentCents > p.budgetCents ? 'bg-warning' : 'bg-foreground/55')} style={{ width: `${Math.min(100, (p.spentCents / p.budgetCents) * 100)}%` }} />
                    </span>
                  ) : null}
                </span>
              )}
              {!p.own && (
                <span className="flex flex-wrap gap-1">
                  {p.gifts.slice(0, 3).map((g, i) => (
                    <span key={i} data-done={g.status === 'bought' || g.status === 'booked' ? '' : undefined} className={cn('pop-gift max-w-full truncate rounded-md px-1.5 py-0.5 text-[11px]', g.status === 'bought' || g.status === 'booked' ? 'bg-success/15 font-medium text-success' : 'bg-muted text-muted-foreground')}>
                      {g.title}, {GIFT_WORD[g.status]}
                    </span>
                  ))}
                  {p.gifts.length === 0 && <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">no ideas yet</span>}
                  {p.gifts.length > 3 && <span className="px-1 text-[11px] text-muted-foreground">+{p.gifts.length - 3}</span>}
                </span>
              )}
              {p.wishes != null && !p.own && (
                <span className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Wishlist</span>
                  <span className="font-medium text-foreground">{p.wishes ? `${p.wishes} to pick from` : 'nothing open'}</span>
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
