'use client';
// What an aisle's quick-add field offers while you type: rows already on the
// list and library entries, as chips under the field. A bought row's chip
// puts it back on the list instead of adding a duplicate; a needed row's chip
// only says it is already there. Matches come from core's
// groceryQuickAddMatches. Mirrors apps/mobile/src/features/groceries/quick-add-matches.tsx.
import { Check, Plus } from "@/components/ui/icons";
import { popKeywordIcon, type GroceryItem, type GroceryQuickAddMatches, type LibraryOverride } from '@homeup/core';
import { cn } from '@/lib/utils';
import { KeywordMark } from '@/components/pop/keyword-glyph';
import { tick } from '@/lib/haptics';

const CHIP_CLASS =
  'relative inline-flex min-h-[36px] items-center gap-1 overflow-hidden rounded-full border border-border px-3 py-1.5 text-sm';

interface QuickAddMatchesProps {
  matches: GroceryQuickAddMatches<GroceryItem>;
  onNeedAgain: (item: GroceryItem) => void;
  onAddLibrary: (entry: LibraryOverride) => void;
}

export function QuickAddMatches({ matches, onNeedAgain, onAddLibrary }: QuickAddMatchesProps) {
  if (matches.items.length === 0 && matches.library.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2 px-1 pt-2">
      {matches.items.map((item) =>
        item.status === 'needed' ? (
          <span key={item.id} className={cn(CHIP_CLASS, 'text-muted-foreground')}>
            <Check className="h-3 w-3" />
            {item.name}
            <span className="text-xs">on the list</span>
          </span>
        ) : (
          <MatchChip key={item.id} name={item.name} label={`Need ${item.name} again`} onClick={() => onNeedAgain(item)} />
        )
      )}
      {matches.library.map((entry) => (
        <MatchChip key={entry.item_name} name={entry.item_name} label={`Add ${entry.item_name} from your library`} onClick={() => onAddLibrary(entry)} />
      ))}
    </div>
  );
}

function MatchChip({ name, label, onClick }: { name: string; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      // Keep focus in the field: a mouse down on the chip would blur it first.
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        tick();
        onClick();
      }}
      aria-label={label}
      className={cn(CHIP_CLASS, 'bg-muted text-foreground hover:bg-accent transition-colors')}
    >
      <Plus className={cn('h-3 w-3 text-primary', popKeywordIcon(name) && 'lucide-glyph')} />
      {/* Pop: the item's keyword picture (eggs, butter, bread) stands in for the glyph. */}
      <KeywordMark text={name} className="size-4" />
      {name}
    </button>
  );
}
