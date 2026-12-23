// HOUP-84: native port of apps/web's groceries-settings.tsx. Reorder aisles
// to set how they group on the shopping list, and set a default unit per
// aisle (both synced via user_settings.grocery_aisle_order/_units, same as
// web) — so preferences set on one device show up on the other.
//
// Deviations from the web version (see report):
//  - HOUP-175: aisle reorder now drags via packages/ui's `ReorderableList`
//    (the HOUP-129 primitive), same long-press-then-drag interaction as
//    web's dnd-kit. Move up/down chevrons stay as the Hearth M3 proof path.
//  - the web `datalist` autocomplete on the unit field becomes
//    `IngredientNameInput` (a generic single-value input with a suggestion
//    dropdown) — RN has no native datalist equivalent.
//  - the `localStorage` mirror of the aisle order (a same-tab web fallback
//    for pre-sync paint) is dropped — native has no localStorage and
//    `userSettings` already round-trips through the DataCacheProvider
//    snapshot for the equivalent cold-start behavior.
import { GROCERY_DISMISS_SETTING_OPTIONS, GROCERY_UNIT_SUGGESTIONS, getAisleMeta, useGroceriesSettings } from "@homeup/core";
import { Pressable, View } from 'react-native';
import { ChevronDown, ChevronUp, GripVertical, RotateCcw, ShoppingCart } from '@homeup/ui/src/icons';
import {
  Text,
  Button,
  IngredientNameInput,
  ListItem,
  ListItemContent,
  ListItemLeading,
  ListItemMeta,
  ListItemTitle,
  ListItemTrailing,
  ReorderableList,
  SegmentedControl,
  GroceryGlyph,
} from '@homeup/ui';
import { useDataCache } from '@/lib/data-cache';
import { SettingsLabel, SettingsPanel } from './settings-panel';

export function GroceriesSettings() {
  const { userSettings, group } = useDataCache();
  const { customAisles, order, reorder, move, isCustomOrder, resetting, resetOrder, units, setUnit, dismiss, changeDismiss } = useGroceriesSettings(userSettings, group?.id);

  return (
    <SettingsPanel icon={ShoppingCart} title="Groceries">
      <View className="gap-1.5">
        <SettingsLabel>Running-low suggestions</SettingsLabel>
        <Text className="px-1 text-caption text-muted-foreground">
          What the X on a suggestion does. Not now hides it until you next buy it. Archive takes it off the list and
          keeps its details in your library.
        </Text>
        <SegmentedControl
          accessibilityLabel="What the X on a running-low suggestion does"
          options={GROCERY_DISMISS_SETTING_OPTIONS}
          value={dismiss}
          onChange={changeDismiss}
        />
      </View>

      <View className="gap-1.5">
        <View className="flex-row items-center justify-between gap-3">
          <SettingsLabel>Aisles</SettingsLabel>
          <Button
            variant="ghost"
            size="sm"
            onPress={resetOrder}
            disabled={!isCustomOrder || resetting}
            className="-my-1"
            textClassName="text-muted-foreground"
          >
            <RotateCcw size={14} className="text-muted-foreground" />
            <Text className="text-[0.8rem] font-medium text-muted-foreground">
              {resetting ? 'Resetting…' : 'Reset order'}
            </Text>
          </Button>
        </View>
        <Text className="px-1 text-caption text-muted-foreground">
          Hold and drag to set the order aisles take on your list. A unit prefills new items in that aisle. Syncs across
          your devices.
        </Text>

        {/* H4: one inset fill with hairlines, not a bordered card. */}
        <ReorderableList
          data={order}
          keyExtractor={(aisle) => aisle}
          onReorder={reorder}
          bordered={false}
          className="overflow-hidden rounded-xl bg-muted/30"
          renderItem={(aisle) => {
            const idx = order.indexOf(aisle);
            const meta = getAisleMeta(aisle, customAisles);
            return (
              <ListItem className="min-h-[52px] gap-2 py-2 pl-2 pr-3">
                <ListItemLeading className="gap-1.5">
                  <GripVertical size={14} className="text-muted-foreground/50" />
                  <GroceryGlyph emoji={meta.icon} size={18} />
                </ListItemLeading>
                <ListItemContent>
                  <ListItemTitle>{meta.label}</ListItemTitle>
                  <ListItemMeta>
                    <IngredientNameInput
                      value={units[aisle] ?? ''}
                      onChange={(v) => setUnit(aisle, v)}
                      suggestions={GROCERY_UNIT_SUGGESTIONS}
                      placeholder="Default unit"
                      className="w-32"
                    />
                  </ListItemMeta>
                </ListItemContent>
                <ListItemTrailing className="gap-0.5">
                  {/* M3 non-gesture proof path for the long-press drag. */}
                  <Pressable
                    onPress={() => move(aisle, -1)}
                    disabled={idx === 0}
                    hitSlop={4}
                    accessibilityRole="button"
                    accessibilityLabel={`Move ${meta.label} up`}
                    className="size-9 items-center justify-center rounded-full active:bg-accent/40"
                  >
                    <ChevronUp size={16} className={idx === 0 ? 'text-muted-foreground/30' : 'text-muted-foreground'} />
                  </Pressable>
                  <Pressable
                    onPress={() => move(aisle, 1)}
                    disabled={idx === order.length - 1}
                    hitSlop={4}
                    accessibilityRole="button"
                    accessibilityLabel={`Move ${meta.label} down`}
                    className="size-9 items-center justify-center rounded-full active:bg-accent/40"
                  >
                    <ChevronDown
                      size={16}
                      className={idx === order.length - 1 ? 'text-muted-foreground/30' : 'text-muted-foreground'}
                    />
                  </Pressable>
                </ListItemTrailing>
              </ListItem>
            );
          }}
        />
      </View>
    </SettingsPanel>
  );
}
