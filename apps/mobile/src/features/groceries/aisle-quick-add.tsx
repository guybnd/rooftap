// An aisle's quick-add row: the field, its add and Details buttons, and the
// matches under it. It holds its own draft, so a keystroke redraws this row
// only, not every visible cell of the list (HOUP-966: the draft used to live
// on the Groceries screen, in the list's renderItem dependencies).
// FlashList reuses cells, so the draft is kept per aisle in `drafts` (one Map
// the screen owns) and read again when the cell shows another aisle.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { Plus } from '@homeup/ui/src/icons';
import { Input, Text } from '@homeup/ui';
import { GRAPHITE_GROUP, groceryQuickAddMatches, type GroceryItem, type LibraryOverride } from '@homeup/core';
import { QuickAddMatches } from './quick-add-matches';

interface AisleQuickAddProps {
  aisleKey: string;
  label: string;
  /** Graphite aisle cards: the card's last row, a plus in the accent. */
  inCard: boolean;
  /** The screen's drafts by aisle key, kept across cell reuse. */
  drafts: Map<string, string>;
  items: GroceryItem[];
  library: LibraryOverride[];
  /** Adds the typed name to the aisle (or brings an exact match back). */
  onSubmit: (draft: string, aisle: string) => void;
  onNeedAgain: (item: GroceryItem) => void;
  onAddLibrary: (name: string, aisle: string) => void;
  onDetails: (aisle: string) => void;
}

function AisleQuickAddView({ aisleKey, label, inCard, drafts, items, library, onSubmit, onNeedAgain, onAddLibrary, onDetails }: AisleQuickAddProps) {
  // The Map is the only store, so a reused cell always shows its aisle's latest draft.
  const [, redraw] = React.useReducer((n: number) => n + 1, 0);
  const draft = drafts.get(aisleKey) ?? '';
  const setDraft = (text: string) => {
    drafts.set(aisleKey, text);
    redraw();
  };
  const matches = React.useMemo(() => groceryQuickAddMatches(items, library, draft), [items, library, draft]);
  const submit = () => {
    onSubmit(draft, aisleKey);
    setDraft('');
  };
  const placeholder = `Add to ${label.toLowerCase()}`;
  const matchChips = (
    <QuickAddMatches
      matches={matches}
      onNeedAgain={(item) => {
        onNeedAgain(item);
        setDraft('');
      }}
      onAddLibrary={(entry) => {
        onAddLibrary(entry.item_name, entry.aisle ?? aisleKey);
        setDraft('');
      }}
    />
  );

  if (inCard) {
    return (
      <>
        <View className="flex-row items-center" style={{ paddingLeft: GRAPHITE_GROUP.row.x, paddingRight: 8, gap: GRAPHITE_GROUP.row.gap, minHeight: GRAPHITE_GROUP.row.minHeight }}>
          <Pressable
            onPress={submit}
            accessibilityRole="button"
            accessibilityLabel={placeholder}
            className="items-center justify-center"
            style={{ width: GRAPHITE_GROUP.tick, height: GRAPHITE_GROUP.tick }}
          >
            <Plus size={16} className="text-primary" />
          </Pressable>
          <Input
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={submit}
            placeholder={placeholder}
            returnKeyType="done"
            className="h-11 flex-1 border-0 bg-transparent px-0 text-body text-foreground"
            style={{ lineHeight: 18 }}
          />
          <Pressable onPress={() => onDetails(aisleKey)} className="h-11 items-center justify-center px-2">
            <Text className="text-xs text-muted-foreground">Details</Text>
          </Pressable>
        </View>
        {matchChips}
      </>
    );
  }
  return (
    <>
      <View className="flex-row items-center gap-2 px-1">
        {/* h-11 + explicit lineHeight: the default h-8 Input clipped
            descenders on native (Android in particular) and keeps the M2
            44px touch floor. */}
        <Input
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={submit}
          placeholder={`${placeholder}…`}
          returnKeyType="done"
          className="h-11 flex-1 px-2.5 text-body text-foreground"
          style={{ lineHeight: 18 }}
        />
        <Pressable onPress={submit} className="h-11 w-11 items-center justify-center rounded-lg border border-input">
          <Plus size={14} className="text-muted-foreground" />
        </Pressable>
        {/* "Details" (web page.tsx): opens the full add-item sheet,
            prefilled to this aisle, for anything beyond a bare name. */}
        <Pressable onPress={() => onDetails(aisleKey)} className="h-11 items-center justify-center px-1">
          <Text className="text-xs text-muted-foreground">Details</Text>
        </Pressable>
      </View>
      {matchChips}
    </>
  );
}

export const AisleQuickAdd = React.memo(AisleQuickAddView);
