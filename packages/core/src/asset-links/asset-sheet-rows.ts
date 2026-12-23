// The "Assigned to this" rows of a car's or a place's page, for both apps:
// what a row lists, opens, assigns and takes off, and the words at its end.

import type { AssetEntityType, AssignableItem } from './asset-links';
import type { useAssetLinks } from './use-asset-links';

export interface AssignedRowActions {
  linked: AssignableItem[];
  candidates: AssignableItem[];
  onOpen: (item: AssignableItem) => void;
  onAssign: (id: string) => void;
  onRemove: (item: AssignableItem) => void;
}

/** `go` leaves the page for an item's own; the app closes the sheet first. */
export function assetSheetRows(
  api: Pick<ReturnType<typeof useAssetLinks>, 'lists' | 'assign' | 'unassign'>,
  assigned: readonly { id: string; value: string | null }[],
  go: (href: string) => void,
) {
  return {
    row: (type: AssetEntityType): AssignedRowActions => ({
      linked: api.lists[type].linked,
      candidates: api.lists[type].candidates,
      onOpen: (item) => go(item.href),
      onAssign: (id) => api.assign(type, id),
      onRemove: (item) => api.unassign(type, item.id),
    }),
    value: (id: string): string => assigned.find((a) => a.id === id)?.value ?? 'None',
  };
}
