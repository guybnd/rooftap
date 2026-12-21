'use client';

// The page of one thing the household owns: a place (HOUP-836) or a car
// (HOUP-873). One component draws what both pages share, in the mocks'
// order: the band (its tile, name, section and Edit), the Hero with its line,
// then the page's own parts, and "Assigned to this ..." with "+ Assign" and
// its rows. Each page passes only its own values and rows.
// Phone twin: apps/mobile/src/components/assets/asset-sheet.tsx.
import { useState, type ReactNode } from 'react';
import type { IconComponent } from "@/components/ui/icons";
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { LeadingTile } from '@/components/ui/leading-tile';
import { PropertyGroup } from '@/components/ui/item-sheet';
import { SearchablePicker, type PickerOption } from '@/components/ui/searchable-picker';
import { cn } from '@/lib/utils';

export function AssetSheet({
  open,
  onOpenChange,
  sectionId,
  Icon,
  name,
  section,
  onEdit,
  hero,
  heroLine,
  heroSize = 40,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sectionId: string;
  Icon: IconComponent;
  name: string;
  /** The band's second line: "Places", "Cars". */
  section: string;
  onEdit: () => void;
  hero: string;
  heroLine: string;
  /** The Hero's size in px: 40 for a place, 30 for a car (each mock's own). */
  heroSize?: number;
  children: ReactNode;
}) {
  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      overlayClassName="bg-black/40"
      className={cn(
        'max-h-[88vh] overflow-y-auto rounded-t-3xl border-t border-border bg-popover text-popover-foreground shadow-xl',
        'pb-[max(1rem,env(safe-area-inset-bottom))]',
        'sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:border',
      )}
      handleClassName="px-0 pt-2.5 pb-1 mb-0 bg-muted/50 sm:hidden"
    >
      {/* The band: which thing, and Edit. */}
      <div className="flex items-center gap-3 border-b border-border bg-muted/50 px-4 pb-2 pt-1 sm:pt-3">
        <LeadingTile sectionId={sectionId} Icon={Icon} size="md" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-foreground">{name}</p>
          <p className="truncate text-xs text-muted-foreground">{section}</p>
        </div>
        <Button type="button" variant="ghost" size="lg" onClick={onEdit}>
          Edit
        </Button>
      </div>

      <div className="space-y-4 px-4 pt-3">
        <div className="px-1">
          <p className="font-heading leading-none tabular-nums text-foreground" style={{ fontSize: heroSize }}>
            {hero}
          </p>
          <p className="mt-1.5 text-[13px] text-muted-foreground">{heroLine}</p>
        </div>
        {children}
      </div>
    </BottomSheet>
  );
}

/** "Assigned to this place / car", its "+ Assign" picker, and its rows. */
export function AssignedSection({
  noun,
  options,
  onPick,
  children,
}: {
  /** "place", "car". */
  noun: string;
  options: readonly PickerOption[];
  onPick: (key: string) => void;
  children: ReactNode;
}) {
  const [assigning, setAssigning] = useState(false);
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between px-1 pt-1">
        <h3 className="font-heading text-[13px] text-foreground">Assigned to this {noun}</h3>
        {options.length > 0 && (
          <button type="button" onClick={() => setAssigning((a) => !a)} className="text-[12.5px] font-semibold text-foreground underline underline-offset-2 hover:text-primary">
            + Assign
          </button>
        )}
      </div>
      {assigning && (
        <SearchablePicker
          options={[...options]}
          value={null}
          onChange={(key) => {
            onPick(key);
            setAssigning(false);
          }}
          placeholder="Pick what to assign"
          searchPlaceholder="Search"
          emptyText="Nothing to assign"
          ariaLabel={`Assign to this ${noun}`}
        />
      )}
      <PropertyGroup>{children}</PropertyGroup>
    </div>
  );
}
