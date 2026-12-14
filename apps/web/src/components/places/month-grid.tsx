'use client';

// HOUP-836 (pick rentlog A): the rent grid on a place's page. Twelve stickers
// for the year: in, late, missing (dashed) and months still to come. Tap one
// to log it. Numbers and colours come from core RENT_GRID_LOOK, ported from
// the mock; the cells from rentYearCells.
// Phone twin: apps/mobile/src/components/places/month-grid.tsx.
import type { CSSProperties } from 'react';
import { RENT_GRID_LOOK as L, type RentCell } from '@homeup/core';
import { cn } from '@/lib/utils';

export function MonthGrid({ cells, selected, onPick }: { cells: readonly RentCell[]; selected?: string | null; onPick: (cell: RentCell) => void }) {
  return (
    <div className="grid" style={{ gridTemplateColumns: `repeat(${L.columns}, minmax(0, 1fr))`, gap: L.gap }}>
      {cells.map((c) => (
        <button
          key={c.month}
          type="button"
          data-state={c.state}
          onClick={() => onPick(c)}
          aria-label={c.description}
          aria-pressed={selected === c.month}
          className={cn('rent-cell outline-none focus-visible:ring-3 focus-visible:ring-ring/50', selected === c.month && 'rent-cell-picked')}
          style={
            {
              borderStyle: c.state === 'missing' ? 'dashed' : 'solid',
              '--cell-day': L.fill[c.state].day,
              '--cell-night': L.fill[c.state].night,
              '--cell-night-edge': c.state === 'in' || c.state === 'late' ? L.fill[c.state].night : 'var(--border)',
            } as CSSProperties
          }
        >
          {c.label}
          <b className="block font-heading tabular-nums" style={{ fontSize: L.daySize, minHeight: '1.25em' }}>
            {c.day}
          </b>
        </button>
      ))}
    </div>
  );
}
