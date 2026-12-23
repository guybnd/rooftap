'use client';

// Archiving a cost and bringing it back, for both apps (HOUP-1148). An
// archived cost counts up to the day it was archived, so the months already
// paid keep it. The server fills in the day too (cost_items_archive_day), so
// the Assistant and the insurance switch only set `archived`.

import { useCallback, useMemo } from 'react';
import type { CostItem } from '../../types';
import { useModules } from '../../modules-store';
import { useToday } from '../../hooks/use-today';
import { undoToast } from '../../undo-toast';
import { compareStrings } from '../../sort';
import { formatMoney } from '../../money-format';
import { CADENCE_LABEL } from './costs';
import { costPriceOn } from './cost-month';
import { costEndedLabel } from './cost-month-view';

/** The change that archives a cost on a day or brings it back. `day` is null on a server without the column. */
export function archivePatch(archived: boolean, day: string | null): Partial<CostItem> {
  return day ? { archived, archived_on: archived ? day : null } : { archived };
}

/** The household's archived costs, the latest first. A shop's own line only remembers its category, so it is not one. */
export function archivedCosts(items: readonly CostItem[]): CostItem[] {
  return items
    .filter((i) => i.archived && !i.deleted && !(i.bank_source && i.cadence === 'one_off'))
    .sort((a, b) => compareStrings(b.archived_on, a.archived_on) || compareStrings(a.name, b.name));
}

/** A row of the Archived list: "Ended 23 Dec" and "$79/mo". */
export function archivedCostRow(item: CostItem): { meta: string; amount: string } {
  const cadence = item.cadence === 'one_off' ? '' : CADENCE_LABEL[item.cadence];
  const ended = item.archived_on ? new Date(`${item.archived_on}T00:00:00`) : null;
  return { meta: costEndedLabel(item), amount: `${formatMoney(costPriceOn(item, ended))}${cadence}` };
}

/** Archive and Bring back for a Costs screen, each with Undo, and the Archived list. */
export function useCostArchive(items: readonly CostItem[], patchRow: (id: string, patch: Partial<CostItem>) => void) {
  const { server } = useModules();
  const today = useToday();
  const day = server('costs.archive-day') ? today : null;
  const archive = useCallback(
    (item: CostItem, archived: boolean) => {
      patchRow(item.id, archivePatch(archived, day));
      undoToast(archived ? `Archived "${item.name}"` : `Brought back "${item.name}"`, () => patchRow(item.id, archivePatch(!archived, day && (item.archived_on ?? day))), { ms: 5000 });
    },
    [patchRow, day],
  );
  return { canArchive: server('costs.redesign'), archive, archived: useMemo(() => archivedCosts(items), [items]) };
}

/** What the cost's sheet says under Archive. */
export function useArchiveHint(): string {
  return useModules().server('costs.archive-day')
    ? 'It stops counting from today. The months before keep it, and you can bring it back.'
    : 'Archived costs still catch their bank payments, but leave every total.';
}
