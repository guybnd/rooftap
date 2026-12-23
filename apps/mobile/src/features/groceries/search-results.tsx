// Groceries search results card (pick page "Grocery search: what you already
// have, right under the bar", option A, Guy 2026-12-20). While a query is
// active one card hangs right under the search bar, above the keyboard:
// rows already on the list first (a Need it button on the ones you have,
// "On the list" on the ones you need), then Add "<query>" filed under its
// guessed aisle, then library entries that aren't on the list. The aisle
// list below dims. Content comes from core grocerySearchResults. Replaces
// the old footer panel (search-add.tsx), which sat under every aisle.
// Web twin: apps/web/src/app/groceries/grocery-search-results.tsx.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { Check, Plus } from '@homeup/ui/src/icons';
import { CardBox, Text, cn, haptics, usePopInk, usePopPage, useStickerStyle, useThemeMaterial } from '@homeup/ui';
import {
  GROCERY_SEARCH_CARD,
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

interface GroceriesSearchResultsProps {
  results: GrocerySearchResults<GroceryItem>;
  /** The typed text, for the highlight. */
  query: string;
  customAisles?: GroceryCustomAisle[];
  /** The learned price for a name (core useGroceryAux), when the row has none of its own. */
  priceFor: (name: string) => number | null;
  onNeedAgain: (item: GroceryItem) => void;
  onAddLibrary: (entry: LibraryOverride) => void;
  onAddPlain: (name: string, aisle: string) => void;
}

/** The matched part of a name in the button colour (mock: "Chick" lit in "Chicken breast"). */
function Lit({ name, query, color }: { name: string; query: string; color: string | undefined }) {
  const q = query.trim().toLowerCase();
  const at = q ? name.toLowerCase().indexOf(q) : -1;
  if (at < 0) return <Text>{name}</Text>;
  return (
    <Text>
      {name.slice(0, at)}
      <Text className={color ? undefined : 'text-primary'} style={color ? { color } : undefined}>
        {name.slice(at, at + q.length)}
      </Text>
      {name.slice(at + q.length)}
    </Text>
  );
}

/** A row you have sits recessed in the card, darker than it (mock: #28094a on the #300D55 card). */
const HAVE_FILL_NIGHT = 'bg-black/15';

function Label({ children }: { children: string }) {
  return (
    <Text
      className="px-3.5 pb-1 pt-2.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground"
    >
      {children}
    </Text>
  );
}

function AisleDot({ aisle, customAisles }: { aisle: string; customAisles?: GroceryCustomAisle[] }) {
  return <View className={cn('h-2 w-2 rounded-full', getAisleColor(aisle, customAisles).dot)} />;
}

/** The small button at a row's end: Need it (button colour) or Add (accent). */
function RowButton({ label, kind, onPress, a11y }: { label: string; kind: 'need' | 'add'; onPress: () => void; a11y: string }) {
  const { pop } = useThemeMaterial();
  const page = usePopPage();
  const ink = usePopInk();
  const fill = kind === 'need' ? page.tints.buttonFill : undefined;
  const sticker = useStickerStyle({ fill, drop: GROCERY_SEARCH_CARD.buttonDrop });
  return (
    <Pressable
      onPress={() => {
        haptics.tick();
        onPress();
      }}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      className={cn(
        'h-[30px] flex-row items-center rounded-full px-[11px]',
        kind === 'add' ? 'bg-primary' : 'bg-secondary',
        pop && 'border-2'
      )}
      style={pop ? [sticker, { borderColor: ink }] : undefined}
    >
      <Text className={cn('text-[12.5px] font-bold', kind === 'add' ? 'text-primary-foreground' : 'text-secondary-foreground')} style={pop ? { color: ink } : undefined}>
        {label}
      </Text>
    </Pressable>
  );
}

export function GroceriesSearchResults({ results, query, customAisles, priceFor, onNeedAgain, onAddLibrary, onAddPlain }: GroceriesSearchResultsProps) {
  const { pop, look } = useThemeMaterial();
  const night = pop && look.dark;
  const page = usePopPage();
  const lit = pop ? page.tints.keywordMark : undefined;
  const qtyLabel = formatEntryQuantity(results);
  const name = (n: string) => <Lit name={n} query={typed} color={lit} />;
  const heading = grocerySearchResultsHeading(results.items);
  const typed = parseGroceryEntry(query).name;

  return (
    <CardBox className="-mt-1 overflow-hidden rounded-[18px] border border-border/60 bg-card">
      {results.items.length > 0 && <Label>{heading}</Label>}
      {results.items.map((item, i) => {
        const needed = item.status === 'needed';
        return (
          <View key={item.id} className={cn('min-h-[52px] flex-row items-center gap-2.5 px-3 py-2', i > 0 && 'border-t border-border', !needed && (night ? HAVE_FILL_NIGHT : 'bg-muted/50'))}>
            <AisleDot aisle={item.aisle} customAisles={customAisles} />
            <View className="min-w-0 flex-1">
              <Text numberOfLines={1} className={cn('text-[14.5px] font-medium', needed ? 'text-foreground' : 'text-muted-foreground')}>
                {name(item.name)}
              </Text>
              <Text numberOfLines={1} className="text-xs text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
                {grocerySearchRowSub(item.aisle, item.price_cents ?? priceFor(item.name), customAisles)}
              </Text>
            </View>
            {needed ? (
              <View accessible accessibilityLabel={`${item.name} is on the list`} className="h-[30px] flex-row items-center gap-1 px-1">
                <Check size={13} className="text-muted-foreground" />
                <Text className="text-[12.5px] font-semibold text-muted-foreground">On the list</Text>
              </View>
            ) : (
              <RowButton label="Need it" kind="need" a11y={`Need ${item.name} again`} onPress={() => onNeedAgain(item)} />
            )}
          </View>
        );
      })}

      {results.addName && (
        <Pressable
          onPress={() => {
            haptics.tick();
            onAddPlain(results.addName!, results.addAisle);
          }}
          accessibilityRole="button"
          accessibilityLabel={`Add ${results.addName} to the list`}
          className={cn('min-h-12 flex-row items-center gap-2.5 px-3 py-2', results.items.length > 0 && 'border-t border-border')}
        >
          <Plus size={16} className={pop ? 'text-foreground' : 'text-primary'} color={night ? page.accent : undefined} />
          {/* Not text-primary under Pop: Text turns that into an underlined ink link; the mock's Add row is plain accent text. */}
          <Text numberOfLines={1} className={cn('min-w-0 flex-1 text-sm font-bold', pop ? 'text-foreground' : 'text-primary')} style={night ? { color: page.accent } : undefined}>
            Add "{results.addName}"{qtyLabel ? ` ${qtyLabel}` : ''}
          </Text>
          <View className="flex-row items-center gap-1.5">
            <AisleDot aisle={results.addAisle} customAisles={customAisles} />
            <Text className="text-xs text-muted-foreground">{getAisleMeta(results.addAisle, customAisles).label}</Text>
          </View>
        </Pressable>
      )}

      {results.librarySuggestions.length > 0 && (
        <View className={cn((results.items.length > 0 || results.addName) && 'border-t border-border')}>
          <Label>From your library</Label>
          {results.librarySuggestions.map((s, i) => (
            <View key={s.item_name} className={cn('min-h-[52px] flex-row items-center gap-2.5 px-3 py-2', i > 0 && 'border-t border-border')}>
              <AisleDot aisle={s.aisle ?? 'other'} customAisles={customAisles} />
              <View className="min-w-0 flex-1">
                <Text numberOfLines={1} className="text-[14.5px] font-medium text-foreground">
                  {name(s.item_name)}
                  {qtyLabel ? <Text className="text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>{` ${qtyLabel}`}</Text> : null}
                </Text>
                <Text numberOfLines={1} className="text-xs text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
                  {grocerySearchRowSub(s.aisle ?? 'other', s.typical_price_cents, customAisles)}
                </Text>
              </View>
              <RowButton label="Add" kind="add" a11y={`Add ${s.item_name} from your library`} onPress={() => onAddLibrary(s)} />
            </View>
          ))}
        </View>
      )}
    </CardBox>
  );
}
