"use client";

import { GROCERY_DISMISS_SETTING_OPTIONS, GROCERY_UNIT_SUGGESTIONS, getAisleMeta, useGroceriesSettings } from "@homeup/core";
import {
  DndContext,
  DragEndEvent,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  closestCenter,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  arrayMove,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useDataCache } from "@/lib/data-cache";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SettingsLabel, SettingsPanel } from "@/components/settings-panel";
import { ShoppingCart, RotateCcw, GripVertical } from "@/components/ui/icons";
import { GroceryGlyph } from '@/components/grocery-glyph';

/**
 * FLUX-65: Groceries aisle settings. Drag the rows to reorder how aisles group on
 * your shopping list (synced via user_settings.grocery_aisle_order), and set a
 * default unit per aisle (user_settings.grocery_aisle_units) that prefills new items.
 */
export function GroceriesSettings() {
  const { userSettings, group } = useDataCache();
  const { customAisles, order, reorder, isCustomOrder, resetting, resetOrder, units, setUnit, dismiss, changeDismiss } = useGroceriesSettings(userSettings, group?.id);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    const from = order.indexOf(String(active.id));
    const to = over ? order.indexOf(String(over.id)) : -1;
    if (from !== to && from !== -1 && to !== -1) reorder(arrayMove(order, from, to));
  };

  return (
    <SettingsPanel icon={ShoppingCart} title="Groceries">
      <div className="space-y-1.5">
        <SettingsLabel>Running-low suggestions</SettingsLabel>
        <p className="px-1 text-xs text-muted-foreground">
          What the X on a suggestion does. Not now hides it until you next buy it. Archive takes it
          off the list and keeps its details in your library.
        </p>
        <SegmentedControl
          ariaLabel="What the X on a running-low suggestion does"
          options={GROCERY_DISMISS_SETTING_OPTIONS}
          value={dismiss}
          onChange={changeDismiss}
        />
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-3">
          <SettingsLabel>Aisles</SettingsLabel>
          <Button
            variant="ghost"
            size="sm"
            onClick={resetOrder}
            disabled={!isCustomOrder || resetting}
            className="-my-1 text-muted-foreground"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {resetting ? "Resetting…" : "Reset order"}
          </Button>
        </div>
        <p className="px-1 text-xs text-muted-foreground">
          Drag to set the order aisles take on your list. A unit prefills new items in that aisle.
          Syncs across your devices.
        </p>

        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={order} strategy={verticalListSortingStrategy}>
            {/* H4: one inset fill with hairlines, not a bordered card per aisle. */}
            <ul className="divide-y divide-border/60 overflow-hidden rounded-xl bg-muted/30">
              {order.map((aisle) => (
                <AisleRow
                  key={aisle}
                  aisle={aisle}
                  meta={getAisleMeta(aisle, customAisles)}
                  unit={units[aisle] ?? ""}
                  onUnitChange={(v) => setUnit(aisle, v)}
                />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      </div>

      <datalist id="grocery-unit-suggestions">
        {GROCERY_UNIT_SUGGESTIONS.map((u) => (
          <option key={u} value={u} />
        ))}
      </datalist>
    </SettingsPanel>
  );
}

function AisleRow({
  aisle,
  meta,
  unit,
  onUnitChange,
}: {
  aisle: string;
  meta: { label: string; icon: string };
  unit: string;
  onUnitChange: (value: string) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: aisle });
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <li
      ref={setNodeRef}
      style={style}
      className="flex min-h-[52px] items-center gap-2 bg-transparent py-1.5 pl-1.5 pr-3"
    >
      <span
        {...attributes}
        {...listeners}
        className="flex size-9 shrink-0 cursor-grab touch-none items-center justify-center text-muted-foreground/60 hover:text-muted-foreground active:cursor-grabbing"
        title="Drag to reorder"
        aria-label={`Reorder ${meta.label}`}
      >
        <GripVertical className="h-4 w-4" />
      </span>
      <GroceryGlyph emoji={meta.icon} size={18} />
      <span className="min-w-0 flex-1 truncate text-sm font-medium">{meta.label}</span>
      <input
        type="text"
        value={unit}
        onChange={(e) => onUnitChange(e.target.value)}
        list="grocery-unit-suggestions"
        placeholder="Unit"
        aria-label={`Default unit for ${meta.label}`}
        maxLength={12}
        className="h-9 w-20 rounded-lg border border-input bg-background/60 px-2 text-center text-sm placeholder:text-muted-foreground focus:border-ring focus:outline-none"
      />
    </li>
  );
}
