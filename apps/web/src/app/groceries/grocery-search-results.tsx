'use client';

// Groceries search results card (pick page "Grocery search: what you already
// have, right under the bar", option A, Guy 2026-12-20). While a query is
// active one card hangs right under the search bar: rows already on the list
// first (Need it on the ones you have, "On the list" on the ones you need),
// then Add "<query>" filed under its guessed aisle, then library entries
// that aren't on the list. The aisle list below dims. Content comes from
// core grocerySearchResults. Replaces the old panel under every aisle
// (grocery-search-add.tsx). Phone twin:
// apps/mobile/src/features/groceries/search-results.tsx.
import { Check, Plus } from '@/components/ui/icons';
import {
  formatEntryQuantity,
  grocerySearchRowSub,
  getAisleColor,
  getAisleMeta,
  grocerySearchResultsHeading,
  parseGroceryEntry,
  type GroceryCustomAisle,
  type GroceryItem,
  type GrocerySearchResults,
  type LibraryOverride,
} from '@homeup/core';
import { cn } from '@/lib/utils';
import { tick } from '@/lib/haptics';

/** The add row's colour: the theme's primary, Vapor's page accent at night (pink, as in the mock). */
// A row you have sits recessed in the card, darker than it at night (mock: #28094a on the #300D55 card).
const HAVE_FILL = 'bg-muted/50 [[data-theme=pop-night]_&]:bg-black/15';
const ADD_COLOR = 'text-primary [[data-theme=pop-night]_&]:text-[var(--pop-accent)]';

interface GrocerySearchResultsCardProps {
  results: GrocerySearchResults<GroceryItem>;
  /** The typed text, for the highlight. */
  query: string;
  customAisles: GroceryCustomAisle[];
  /** The learned price for a name, when the row has none of its own. */
  priceFor: (name: string) => number | null | undefined;
  onNeedAgain: (item: GroceryItem) => void;
  onAddLibrary: (entry: LibraryOverride) => void;
  onAddPlain: (name: string, aisle: string) => void;
}

/** The matched part of a name lit (Pop: the keyword colour). */
function Lit({ name, query }: { name: string; query: string }) {
  const q = query.trim().toLowerCase();
  const at = q ? name.toLowerCase().indexOf(q) : -1;
  if (at < 0) return <>{name}</>;
  return (
    <>
      {name.slice(0, at)}
      <span className="text-primary" style={{ color: 'var(--pop-kw-in, var(--pop-kw, var(--primary)))' }}>
        {name.slice(at, at + q.length)}
      </span>
      {name.slice(at + q.length)}
    </>
  );
}

function Label({ children }: { children: string }) {
  return <p className="px-3.5 pb-1 pt-2.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">{children}</p>;
}

function AisleDot({ aisle, customAisles }: { aisle: string; customAisles: GroceryCustomAisle[] }) {
  return <span className={cn('h-2 w-2 shrink-0 rounded-full', getAisleColor(aisle, customAisles).dot)} />;
}

/** The small button at a row's end. Pop dresses bg-muted as the button-colour
 *  sticker and bg-primary as the accent one (globals.css). */
function RowButton({ label, kind, onClick, a11y }: { label: string; kind: 'need' | 'add'; onClick: () => void; a11y: string }) {
  return (
    <button
      type="button"
      // Keep focus in the search field: a mouse down would blur it first.
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        tick();
        onClick();
      }}
      aria-label={a11y}
      className={cn(
        'inline-flex h-[30px] shrink-0 items-center rounded-full px-[11px] text-[12.5px] font-bold transition-colors',
        kind === 'add' ? 'bg-primary text-primary-foreground hover:bg-primary/90' : 'bg-muted text-foreground hover:bg-accent'
      )}
    >
      {label}
    </button>
  );
}

export function GrocerySearchResultsCard({ results, query, customAisles, priceFor, onNeedAgain, onAddLibrary, onAddPlain }: GrocerySearchResultsCardProps) {
  const qtyLabel = formatEntryQuantity(results);
  const typed = parseGroceryEntry(query).name;
  const rowClass = 'flex min-h-[52px] items-center gap-2.5 px-3 py-2';

  return (
    <div data-search-results="" className="mt-2 overflow-hidden rounded-[18px] border border-border/60 bg-card shadow-[var(--card-shadow)]">
      {results.items.length > 0 && <Label>{grocerySearchResultsHeading(results.items)}</Label>}
      {results.items.map((item, i) => {
        const needed = item.status === 'needed';
        return (
          <div key={item.id} className={cn(rowClass, i > 0 && 'border-t border-border', !needed && HAVE_FILL)}>
            <AisleDot aisle={item.aisle} customAisles={customAisles} />
            <span className="min-w-0 flex-1">
              <span className={cn('block truncate text-[14.5px] font-medium', needed ? 'text-foreground' : 'text-muted-foreground')}>
                <Lit name={item.name} query={typed} />
              </span>
              <span className="block truncate text-xs tabular-nums text-muted-foreground">{grocerySearchRowSub(item.aisle, item.price_cents ?? priceFor(item.name), customAisles)}</span>
            </span>
            {needed ? (
              <span aria-label={`${item.name} is on the list`} className="inline-flex h-[30px] items-center gap-1 px-1 text-[12.5px] font-semibold text-muted-foreground">
                <Check className="h-3.5 w-3.5" />
                On the list
              </span>
            ) : (
              <RowButton label="Need it" kind="need" a11y={`Need ${item.name} again`} onClick={() => onNeedAgain(item)} />
            )}
          </div>
        );
      })}

      {results.addName && (
        // The divider sits on a wrapper: Pop dresses a button with border-border as a sticker.
        <div className={cn(results.items.length > 0 && 'border-t border-border')}>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              tick();
              onAddPlain(results.addName!, results.addAisle);
            }}
            aria-label={`Add ${results.addName} to the list`}
            className="flex min-h-12 w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-accent/40"
          >
            <Plus className={cn('h-4 w-4 shrink-0', ADD_COLOR)} strokeWidth={2.6} />
            <span className={cn('min-w-0 flex-1 truncate text-sm font-bold', ADD_COLOR)}>
              Add “{results.addName}”{qtyLabel && <span className="tabular-nums"> {qtyLabel}</span>}
            </span>
            <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
              <AisleDot aisle={results.addAisle} customAisles={customAisles} />
              {getAisleMeta(results.addAisle, customAisles).label}
            </span>
          </button>
        </div>
      )}

      {results.librarySuggestions.length > 0 && (
        <div className={cn((results.items.length > 0 || results.addName) && 'border-t border-border')}>
          <Label>From your library</Label>
          {results.librarySuggestions.map((s, i) => (
            <div key={s.item_name} className={cn(rowClass, i > 0 && 'border-t border-border')}>
              <AisleDot aisle={s.aisle ?? 'other'} customAisles={customAisles} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14.5px] font-medium text-foreground">
                  <Lit name={s.item_name} query={typed} />
                  {qtyLabel && <span className="tabular-nums text-muted-foreground"> {qtyLabel}</span>}
                </span>
                <span className="block truncate text-xs tabular-nums text-muted-foreground">{grocerySearchRowSub(s.aisle ?? 'other', s.typical_price_cents, customAisles)}</span>
              </span>
              <RowButton label="Add" kind="add" a11y={`Add ${s.item_name} from your library`} onClick={() => onAddLibrary(s)} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
