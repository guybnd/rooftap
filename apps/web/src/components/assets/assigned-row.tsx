'use client';

// HOUP-836: one row of "Assigned to this place" (and, with Cars, HOUP-873,
// "Assigned to this car"): what is assigned, tap to open it, take it off, and
// a picker to assign one more. Cost lines also carry what they are for the
// place (Rent, Mortgage, Building fees). The data and the rules come from
// core usePlace; this only draws them.
// Phone twin: apps/mobile/src/components/assets/assigned-row.tsx.
import { X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { ASSET_LINK_ROLE_LABEL, ASSET_LINK_ROLES, type AssetLinkRole, type AssignableItem, type SectionHue } from '@homeup/core';
import { LeadingTile } from '@/components/ui/leading-tile';
import { ChoiceChips, PropertyRow } from '@/components/ui/item-sheet';
import { SearchablePicker } from '@/components/ui/searchable-picker';

const ROLE_CHOICES = [{ value: '' as const, label: 'Other' }, ...ASSET_LINK_ROLES.map((r) => ({ value: r, label: ASSET_LINK_ROLE_LABEL[r] }))];

export function AssignedRow({
  id,
  sectionId,
  hue,
  Icon,
  label,
  value,
  linked,
  candidates,
  pickLabel,
  onOpen,
  onAssign,
  onRemove,
  onRole,
}: {
  id: string;
  sectionId: string;
  /** A hue to wear instead of the section's (the mock's lime Cost lines tile). */
  hue?: SectionHue;
  Icon: LucideIcon;
  label: string;
  value: string;
  linked: readonly AssignableItem[];
  candidates: readonly AssignableItem[];
  /** "From Costs", "From Insurance", "From To-dos". */
  pickLabel: string;
  onOpen: (item: AssignableItem) => void;
  onAssign: (itemId: string) => void;
  onRemove: (item: AssignableItem) => void;
  /** Cost lines only: change what a line is for the place. */
  onRole?: (item: AssignableItem, role: AssetLinkRole | null) => void;
}) {
  return (
    <PropertyRow id={id} leading={<LeadingTile sectionId={sectionId} hue={hue} Icon={Icon} size="sm" />} label={label} value={value} valueSet={linked.length > 0}>
      <div className="space-y-2">
        {linked.map((item) => (
          <div key={item.id} className="space-y-1.5">
            <div className="flex min-h-9 items-center gap-2">
              <button type="button" onClick={() => onOpen(item)} className="flex min-w-0 flex-1 items-center gap-2 text-left hover:text-primary" aria-label={`Open ${item.title}`}>
                <span className="truncate text-sm font-medium">{item.title}</span>
                {item.value && <span className="ml-auto shrink-0 text-xs tabular-nums text-muted-foreground">{item.value}</span>}
              </button>
              <button
                type="button"
                onClick={() => onRemove(item)}
                className="shrink-0 p-1 text-muted-foreground hover:text-destructive"
                aria-label={`Take ${item.title} off`}
                title="Take it off"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            {onRole && (
              <ChoiceChips
                options={ROLE_CHOICES}
                value={item.role ?? ''}
                onChange={(r) => onRole(item, r || null)}
                ariaLabel={`What ${item.title} is for`}
              />
            )}
          </div>
        ))}
        {candidates.length > 0 ? (
          <SearchablePicker
            options={candidates.map((x) => ({ value: x.id, primary: x.title, secondary: x.value ?? undefined }))}
            value={null}
            onChange={(itemId) => onAssign(itemId)}
            placeholder={pickLabel}
            searchPlaceholder="Search"
            emptyText="Nothing to assign"
            ariaLabel={pickLabel}
          />
        ) : (
          !linked.length && <p className="text-xs text-muted-foreground">Nothing to assign yet.</p>
        )}
      </div>
    </PropertyRow>
  );
}
