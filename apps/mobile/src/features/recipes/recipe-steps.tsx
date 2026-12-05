// Recipes v2 R1: the recipe's Steps (mockup 3A), native twin of
// apps/web/src/app/recipes/recipe-steps.tsx. One card, a hairline row per
// step (H4): the step number, the text, the ingredients it uses as portal
// chips with amounts (tap opens the ingredient in place, PC), and its
// timers. "Show original" swaps the tidy text for the book's own wording.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { ChefHat, Plus, Thermometer, Timer } from 'lucide-react-native';
import { Button, CardBox, Text, PortalChip, cn } from '@homeup/ui';
import {
  formatTimerDuration,
  hasOriginalWording,
  ingredientPillLabel,
  stepIngredients,
  type RecipeIngredient,
  type RecipeStep,
  type RecipeStepTimer,
} from '@homeup/core';

export interface RecipeStepsProps {
  steps: RecipeStep[];
  ingredients: RecipeIngredient[];
  onOpenIngredient?: (ing: RecipeIngredient) => void;
  /** Draws a step's timer; default is plain meta text. Running cooks pass a tappable chip. */
  renderTimer?: (timer: RecipeStepTimer, stepIndex: number, timerIndex: number) => React.ReactNode;
  /** The step a running cook is on, tinted so it is easy to find. */
  currentStep?: number | null;
  /** Opens the editor at the Steps; with no steps the section invites adding them. */
  onAddSteps?: () => void;
}

const TABULAR = { fontVariant: ['tabular-nums' as const] };

export function RecipeSteps({ steps, ingredients, onOpenIngredient, renderTimer, currentStep, onAddSteps }: RecipeStepsProps) {
  const [showOriginal, setShowOriginal] = React.useState(false);
  const canShowOriginal = hasOriginalWording(steps);

  // A recipe saved with ingredients only still shows where its method goes,
  // and what adding one unlocks (timers, cook mode), so it never reads as a
  // shopping list with nothing else to it.
  if (steps.length === 0) {
    return (
      <View className="gap-2">
        <Text className="px-1 text-micro-label uppercase text-muted-foreground">Steps</Text>
        <CardBox className="items-start gap-3 rounded-3xl border border-border/60 bg-card p-4">
          <View className="flex-row items-start gap-3">
            <View className="h-9 w-9 items-center justify-center rounded-xl bg-muted">
              <ChefHat size={16} className="text-muted-foreground" />
            </View>
            <View className="min-w-0 flex-1 gap-1">
              <Text className="text-sm font-medium text-foreground">No steps yet</Text>
              <Text className="text-sm text-muted-foreground">
                Add the method and each step gets its own timers, plus a cook mode that walks you through it.
              </Text>
            </View>
          </View>
          {onAddSteps && (
            <Button variant="outline" onPress={onAddSteps} className="h-11 self-start">
              <Plus size={14} className="text-foreground" />
              <Text className="text-sm font-medium text-foreground">Add steps</Text>
            </Button>
          )}
        </CardBox>
      </View>
    );
  }

  return (
    <View className="gap-2">
      <View className="min-h-6 flex-row items-center justify-between px-1">
        <Text className="text-micro-label uppercase text-muted-foreground">Steps</Text>
        {canShowOriginal && (
          <Pressable
            onPress={() => setShowOriginal((v) => !v)}
            accessibilityRole="button"
            hitSlop={{ top: 10, bottom: 10 }}
            className="-my-2 h-10 justify-center rounded-lg px-2"
          >
            <Text className="text-xs font-medium text-primary">{showOriginal ? 'Show tidy steps' : 'Show original'}</Text>
          </Pressable>
        )}
      </View>
      <CardBox className="overflow-hidden rounded-3xl border border-border/60 bg-card">
        {steps.map((step, i) => {
          const used = stepIngredients(step, ingredients);
          const text = showOriginal && step.original ? step.original : step.text;
          const current = currentStep === i;
          return (
            <View
              key={i}
              className={cn('flex-row gap-3 px-4 py-3.5', i > 0 && 'border-t border-border/60', current && 'bg-accent/50')}
            >
              <Text
                className={cn('w-5 pt-px font-mono text-xs', current ? 'text-primary' : 'text-muted-foreground')}
                style={TABULAR}
              >
                {i + 1}
              </Text>
              <View className="min-w-0 flex-1 gap-2">
                <Text className="text-sm leading-relaxed text-foreground">{text}</Text>
                {(used.length > 0 || !!step.temp) && (
                  <View className="flex-row flex-wrap items-center gap-2">
                    {!!step.temp && (
                      <View className="flex-row items-center gap-1">
                        <Thermometer size={13} className="text-muted-foreground" />
                        <Text className="font-mono text-xs text-muted-foreground">{step.temp}</Text>
                      </View>
                    )}
                    {used.map((ing) =>
                      onOpenIngredient ? (
                        <PortalChip key={ing.id} label={ingredientPillLabel(ing)} onOpen={() => onOpenIngredient(ing)} />
                      ) : (
                        <Text key={ing.id} className="text-xs text-muted-foreground">
                          {ingredientPillLabel(ing)}
                        </Text>
                      ),
                    )}
                  </View>
                )}
                {step.timers.length > 0 && (
                  <View className="flex-row flex-wrap items-center gap-2">
                    {step.timers.map((t, j) =>
                      renderTimer ? (
                        <React.Fragment key={j}>{renderTimer(t, i, j)}</React.Fragment>
                      ) : (
                        <View key={j} className="flex-row items-center gap-1">
                          <Timer size={13} className="text-muted-foreground" />
                          <Text className="text-xs text-muted-foreground">
                            {t.label} · <Text className="font-mono text-xs text-muted-foreground">{formatTimerDuration(t.seconds)}</Text>
                          </Text>
                        </View>
                      ),
                    )}
                  </View>
                )}
              </View>
            </View>
          );
        })}
      </CardBox>
    </View>
  );
}
