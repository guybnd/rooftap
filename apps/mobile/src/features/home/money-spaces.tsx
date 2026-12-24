// Hearth v2: the Budget and Bills Spaces, native twins of apps/web/src/app/
// home/money-spaces.tsx. Home is one dashboard, so these sit in Spaces with
// Groceries whether or not their shortcut is on. Tapping a shortcut filters
// Home down to its Space, shown `expanded` (every bar and row, not just the
// first few).
//
// Budget is the Costs hero in small (Guy, 2026-10-24): what is paid so far
// out of the goal, with the same status lines (core goalStatus: under goal so
// far, then where the month is heading), and the Costs glance card (Latest
// with recent spending, and Worth a look). Expanded adds the category bars
// from core home-lens.ts. Category hues key those bars only (a chart series,
// as on the Costs page); bill rows lead with the neutral category chip (H2).
// The fills are a static map for NativeWind's build-time class extraction,
// mirroring core CATEGORY_COLOR (see features/costs/cost-card.tsx).
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Plus, Receipt, Wallet } from '@homeup/ui/src/icons';
import { Card, PopPressable, ProgressBar, Text, popSticker, usePopPage, useThemeMaterial } from '@homeup/ui';
import { billsSpace, useBudgetSpace, type CostItem, type Group } from '@homeup/core';
import { CostModal } from '@/features/costs/cost-modal';
import { CATEGORY_BAR_FILL, CategoryChip } from '@/features/costs/cost-card';
import { CostsGlanceCard } from '@/features/costs/costs-glance';
import { GoalStatusLines } from '@/features/costs/goal-status';
import { useDataCache } from '@/lib/data-cache';
import { TileHeader } from './section-tiles';

const tabular = { fontVariant: ['tabular-nums' as const] };

export function BudgetSpace({
  group,
  currentUserId,
  costItems,
  budgetCents,
  expanded,
  now,
}: {
  group: Group;
  currentUserId: string | null;
  costItems: CostItem[];
  budgetCents: number | null;
  expanded: boolean;
  now: Date;
}) {
  const router = useRouter();
  const { userSettings } = useDataCache();
  // Pop: Add cost is a quiet sticker (tint, ink outline, hard drop), so it reads as a button.
  const addCostMaterial = useThemeMaterial();
  const addCostPage = usePopPage();
  const addCostInk = addCostPage.look.ink;
  const addCostPop = addCostMaterial.pop
    ? popSticker(addCostPage.tints.buttonFill, addCostPage.look)
    : undefined;
  const openCosts = () => router.push('/costs');
  const { figure, meter, askForGoal, status, discountNote, bars, glance, addCost, sheet } = useBudgetSpace({
    group,
    currentUserId,
    costItems,
    budgetCents,
    expanded,
    now,
    settings: userSettings,
    openCosts,
  });

  return (
    <View>
      <Card size="sm" sectionId="costs">
        <View className="gap-4 px-4">
          <Pressable onPress={openCosts} accessibilityRole="button" accessibilityLabel="Budget, open Costs" className="gap-2">
            <TileHeader Icon={Wallet} sectionId="costs" title="Budget" />
            {figure ? (
              <View className="flex-row items-baseline gap-2 pt-2">
                <Text className="text-title font-semibold text-foreground" style={tabular}>
                  {figure.paid}
                </Text>
                <Text className="text-caption text-muted-foreground" style={tabular}>
                  {figure.of}
                </Text>
              </View>
            ) : (
              <View className="mt-2 h-7 w-32 rounded-md bg-muted" accessibilityLabel="Reading your bank payments" />
            )}
            {meter && <ProgressBar {...meter} className="h-[3px]" />}
            {askForGoal && <Text className="text-caption text-muted-foreground">Set a monthly budget in Costs to track spend against it.</Text>}
            <GoalStatusLines lines={status} />
            {discountNote && <Text className="text-caption text-warning">{discountNote}</Text>}
          </Pressable>
          {bars.length > 0 && (
            <View className="gap-3" accessibilityLabel="By category">
              {bars.map((c) => (
                <View key={c.key} className="gap-1.5">
                  <View className="flex-row items-baseline justify-between gap-3">
                    <Text numberOfLines={1} className="min-w-0 shrink text-body text-foreground">
                      {c.label}
                    </Text>
                    <Text className="font-mono text-caption text-muted-foreground" style={tabular}>
                      {c.amount}
                    </Text>
                  </View>
                  <ProgressBar value={c.value} total={c.total} fillClassName={CATEGORY_BAR_FILL[c.key]} className="h-[3px]" />
                </View>
              ))}
            </View>
          )}
          <View className="-mx-4">
            <CostsGlanceCard {...glance} />
          </View>
          <PopPressable
            onPress={addCost}
            accessibilityRole="button"
            accessibilityLabel="Add cost"
            hitSlop={6}
            className="min-h-9 flex-row items-center gap-1.5 self-start rounded-full bg-muted px-3.5"
            style={addCostPop}
          >
            <Plus size={14} className={addCostPop ? undefined : 'text-foreground'} color={addCostPop ? addCostInk : undefined} />
            <Text className="text-xs font-medium text-foreground" style={addCostPop ? { color: addCostInk, fontWeight: '700' } : undefined}>Add cost</Text>
          </PopPressable>
        </View>
      </Card>

      <CostModal key={sheet.key} open={sheet.open} groupId={group.id} currentUserId={currentUserId} onClose={sheet.close} onSave={sheet.onSave} />
    </View>
  );
}

export function BillsSpace({ costItems, expanded, now }: { costItems: CostItem[]; expanded: boolean; now: Date }) {
  const router = useRouter();
  const { empty, due, rows, hidden } = billsSpace(costItems, expanded, now);

  return (
    <Pressable onPress={() => router.push('/costs')} accessibilityRole="button" accessibilityLabel="Bills">
      <Card size="sm" sectionId="costs">
        <View className="gap-3 px-4">
          <TileHeader
            Icon={Receipt}
            sectionId="costs"
            title="Bills"
            right={<Text className="text-caption text-muted-foreground">Next 30 days</Text>}
          />
          {empty ? (
            <Text className="text-body text-muted-foreground">No bills due in the next 30 days.</Text>
          ) : (
            <>
              {due && (
                <View className="flex-row items-baseline gap-2">
                  <Text className="text-title font-semibold text-foreground" style={tabular}>
                    {due.total}
                  </Text>
                  <Text className="text-caption text-muted-foreground" style={tabular}>
                    {due.across}
                  </Text>
                </View>
              )}
              <View>
                {rows.map((row, index) => (
                  <View key={row.key} className={`flex-row items-center gap-3 py-2.5 ${index > 0 ? 'border-t border-border' : ''}`}>
                    {row.category && <CategoryChip category={row.category} />}
                    <View className="min-w-0 flex-1 gap-0.5">
                      <Text numberOfLines={1} className="text-body font-medium text-foreground">
                        {row.name}
                      </Text>
                      <Text numberOfLines={1} className="text-caption text-muted-foreground">
                        <Text className={row.warn ? 'text-caption text-warning' : 'text-caption text-muted-foreground'}>{row.when}</Text>
                        {row.provider ? ` · ${row.provider}` : ''}
                      </Text>
                    </View>
                    {row.amount && (
                      <Text className="font-mono text-body text-foreground" style={tabular}>
                        {row.amount}
                      </Text>
                    )}
                  </View>
                ))}
              </View>
              {hidden > 0 && (
                <Text className="text-caption text-muted-foreground" style={tabular}>
                  +{hidden} more
                </Text>
              )}
            </>
          )}
        </View>
      </Card>
    </Pressable>
  );
}
