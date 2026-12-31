'use client';

// A recipe's numbers for one serving, as chips on a card that opens their
// sheet: four fields, and an estimate from the ingredients for the asking.
// Logic: core use-recipe-nutrition.ts. Phone twin: apps/mobile/src/features/recipes/nutrition-card.tsx.
import type { RecipeNutritionView } from '@homeup/core';
import { Button } from '@/components/ui/button';
import { ChefHat, Droplet, Dumbbell, Flame, Sparkles, Wheat } from '@/components/ui/icons';
import { Input } from '@/components/ui/input';
import { ItemFormSheet } from '@/components/ui/item-form-sheet';
import { PropertyGroup, PropertyIcon, PropertyRow } from '@/components/ui/item-sheet';
import { UnitField } from '@/components/ui/unit-field';

const SECTION = { id: 'recipes', Icon: ChefHat };
const ICONS = { kcal: Flame, protein_g: Dumbbell, carbs_g: Wheat, fat_g: Droplet };

export function PerServing({ view }: { view: RecipeNutritionView }) {
  const { card, sheet } = view;
  return (
    <>
      {card && (
        <button type="button" onClick={view.openSheet} title="Change the numbers" className="block w-full space-y-2 rounded-3xl border border-border/60 bg-card p-4 text-left shadow-[var(--card-shadow)]">
          <span className="flex items-baseline justify-between gap-3">
            <span className="font-heading text-base font-semibold text-foreground">{card.title}</span>
            <span className="text-[13px] font-medium text-muted-foreground">{card.note}</span>
          </span>
          <span className="flex flex-wrap gap-[7px]">
            {card.chips.map((chip) => (
              <span key={chip} className="rounded-xl bg-muted px-2.5 py-[3px] text-[13px] font-semibold tabular-nums text-foreground">
                {chip}
              </span>
            ))}
          </span>
        </button>
      )}
      <ItemFormSheet
        isOpen={sheet.open}
        onClose={sheet.onClose}
        section={SECTION}
        title={sheet.title}
        onSubmit={sheet.submit}
        canSubmit={sheet.canSave}
        onDelete={sheet.onRemove}
        deleteLabel="Remove the numbers"
      >
        <PropertyGroup>
          {sheet.fields.map((f) => (
            <PropertyRow
              key={f.id}
              id={f.id}
              leading={<PropertyIcon Icon={ICONS[f.id]} />}
              label={f.label}
              control={
                <UnitField unit={f.unit}>
                  <Input value={f.value} onChange={(e) => f.onChangeText(e.target.value)} inputMode="decimal" aria-label={`${f.label}, in ${f.unit}`} />
                </UnitField>
              }
            />
          ))}
        </PropertyGroup>
        {sheet.canEstimate && (
          <Button type="button" variant="outline" size="sm" className="self-start" disabled={sheet.estimating} onClick={sheet.estimate}>
            <Sparkles className="h-3.5 w-3.5" />
            {sheet.estimating ? 'Working it out' : 'Estimate from the ingredients'}
          </Button>
        )}
      </ItemFormSheet>
    </>
  );
}
