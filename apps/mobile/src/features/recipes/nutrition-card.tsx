// A recipe's numbers for one serving, as chips on a card that opens their
// sheet: four fields, and an estimate from the ingredients for the asking.
// Logic: core use-recipe-nutrition.ts. Web twin: apps/web/src/app/recipes/nutrition-card.tsx.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import type { RecipeNutritionView } from '@homeup/core';
import { Button, Card, Input, ItemFormSheet, PropertyGroup, PropertyIcon, PropertyRow, Text, UnitField } from '@homeup/ui';
import { ChefHat, Droplet, Dumbbell, Flame, Sparkles, Wheat } from '@homeup/ui/src/icons';

const SECTION = { id: 'recipes', Icon: ChefHat };
const ICONS = { kcal: Flame, protein_g: Dumbbell, carbs_g: Wheat, fat_g: Droplet };

export function PerServing({ view }: { view: RecipeNutritionView }) {
  const { card, sheet } = view;
  return (
    <>
      {card && (
        <Pressable onPress={view.openSheet} accessibilityRole="button" accessibilityLabel={`${card.title}, ${card.chips.join(', ')}, ${card.note}`} accessibilityHint="Change the numbers" className="active:opacity-80">
          <Card className="gap-2 rounded-3xl px-4">
            <View className="flex-row items-baseline justify-between gap-3">
              <Text className="font-heading text-base font-semibold text-foreground">{card.title}</Text>
              <Text className="shrink text-[13px] font-medium text-muted-foreground">{card.note}</Text>
            </View>
            <View className="flex-row flex-wrap gap-[7px]">
              {card.chips.map((chip) => (
                <View key={chip} className="rounded-xl bg-muted px-2.5 py-[3px]">
                  <Text className="text-[13px] font-semibold text-foreground" style={{ fontVariant: ['tabular-nums'] }}>
                    {chip}
                  </Text>
                </View>
              ))}
            </View>
          </Card>
        </Pressable>
      )}
      <ItemFormSheet
        open={sheet.open}
        onOpenChange={(next) => !next && sheet.onClose()}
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
                  <Input value={f.value} onChangeText={f.onChangeText} keyboardType="decimal-pad" selectTextOnFocus accessibilityLabel={`${f.label}, in ${f.unit}`} />
                </UnitField>
              }
            />
          ))}
        </PropertyGroup>
        {sheet.canEstimate && (
          <Button variant="outline" size="sm" className="self-start" disabled={sheet.estimating} onPress={sheet.estimate}>
            <Sparkles size={14} className="text-foreground" />
            <Text className="text-sm font-medium text-foreground">{sheet.estimating ? 'Working it out' : 'Estimate from the ingredients'}</Text>
          </Button>
        )}
      </ItemFormSheet>
    </>
  );
}
