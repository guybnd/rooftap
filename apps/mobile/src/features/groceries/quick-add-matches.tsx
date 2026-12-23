// What an aisle's quick-add field offers while you type: rows already on the
// list and library entries, as chips under the field. A bought row's chip
// puts it back on the list instead of adding a duplicate; a needed row's chip
// only says it is already there. Matches come from core's
// groceryQuickAddMatches. Mirrors apps/web/src/app/groceries/quick-add-matches.tsx.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { Check, Plus } from '@homeup/ui/src/icons';
import { Text, haptics, usePopInk, usePopKeywordGlyph, usePopPage, useThemeMaterial, cn } from '@homeup/ui';
import { type GroceryItem, type GroceryQuickAddMatches, type LibraryOverride } from '@homeup/core';

const CHIP_CLASS = 'min-h-9 flex-row items-center gap-1 rounded-full border border-border bg-muted px-3 py-1.5';

interface QuickAddMatchesProps {
  matches: GroceryQuickAddMatches<GroceryItem>;
  onNeedAgain: (item: GroceryItem) => void;
  onAddLibrary: (entry: LibraryOverride) => void;
}

export function QuickAddMatches({ matches, onNeedAgain, onAddLibrary }: QuickAddMatchesProps) {
  if (matches.items.length === 0 && matches.library.length === 0) return null;
  return (
    <View className="flex-row flex-wrap gap-2 px-1 pt-2">
      {matches.items.map((item) =>
        item.status === 'needed' ? (
          <MatchChip key={item.id} name={item.name} onList />
        ) : (
          <MatchChip key={item.id} name={item.name} label={`Need ${item.name} again`} onPress={() => onNeedAgain(item)} />
        )
      )}
      {matches.library.map((entry) => (
        <MatchChip key={entry.item_name} name={entry.item_name} label={`Add ${entry.item_name} from your library`} onPress={() => onAddLibrary(entry)} />
      ))}
    </View>
  );
}

function MatchChip({ name, label, onPress, onList }: { name: string; label?: string; onPress?: () => void; onList?: boolean }) {
  const { pop } = useThemeMaterial();
  const page = usePopPage();
  const ink = usePopInk();
  // Pop: the item's keyword picture (eggs, butter, bread) stands in for the + glyph.
  const Keyword = usePopKeywordGlyph(name);
  const body = (
    <>
      {onList ? (
        <Check size={12} className="text-muted-foreground" />
      ) : Keyword ? (
        <Keyword size={16} color={page.look.dark ? page.look.ink : page.tints.keywordMark} />
      ) : (
        <Plus size={12} className="text-primary" />
      )}
      <Text className={cn('text-sm', onList ? 'text-muted-foreground' : 'text-foreground')} style={pop && !onList ? { color: ink, fontWeight: '600' } : undefined}>
        {name}
      </Text>
      {onList ? <Text className="text-xs text-muted-foreground">on the list</Text> : null}
    </>
  );
  if (onList) {
    return (
      <View accessible accessibilityLabel={`${name} is already on the list`} className={cn(CHIP_CLASS, 'bg-transparent')}>
        {body}
      </View>
    );
  }
  return (
    <Pressable
      onPress={() => {
        haptics.tick();
        onPress?.();
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      className={CHIP_CLASS}
      style={pop ? { backgroundColor: page.tints.buttonFill, borderWidth: 2, borderColor: ink } : undefined}
    >
      {body}
    </Pressable>
  );
}
