// Recipes v2 R5: the match step after a scan. "9 of 12 matched to Groceries"
// as the lede, then only what needs you: close names to confirm (Same / New),
// new items with an add-to-list switch, the matched ones collapsed into chips,
// and the household's staples, which never go on the list. "Same" and "New"
// apply at once and teach future scans (an alias row); the switches apply on
// the footer button, which then opens the review sheet.
// Web twin: apps/web/src/app/recipes/scan-match-sheet.tsx.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { X } from '@homeup/ui/src/icons';
import {
  BottomSheet,
  BottomSheetScrollView,
  Button,
  HeroLede,
  Input,
  ListGroup,
  ListItem,
  ListItemContent,
  ListItemMeta,
  ListItemTitle,
  ListItemTrailing,
  Switch,
  Text,
  cn,
} from '@homeup/ui';
import { ingredientMatchKey, scanFreshName, scanDotClass, scanStatusWord, useScanMatchSheet, type ScanMatchSheetProps } from '@homeup/core';


export function ScanMatchSheet({ open, ...props }: ScanMatchSheetProps) {
  const { canRemember, staplesShown, onDone } = props;
  const m = useScanMatchSheet(props);
  const { summary, counted } = m;

  return (
    <BottomSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onDone();
      }}
      className="pb-4"
      keyboardAware
    >
      <View className="gap-2 px-4 pb-3">
        <Text className="text-micro-label uppercase text-muted-foreground">Match to Groceries</Text>
        <HeroLede
          value={summary.matched.length}
          label={`of ${counted} matched to Groceries`}
          meter={counted > 0 ? { done: summary.matched.length, total: counted } : undefined}
          tone={summary.check.length === 0 ? 'success' : 'neutral'}
        />
      </View>

      <BottomSheetScrollView keyboardShouldPersistTaps="handled">
        <View className="gap-4 px-4 pb-2">
          {summary.check.length > 0 && (
            <Section label={`Check ${summary.check.length === 1 ? 'this one' : `these ${summary.check.length}`}`}>
              {summary.check.map((r) => (
                <ListItem key={r.ingredient.id} className="items-center">
                  <ListItemContent>
                    <ListItemTitle>{ingredientMatchKey(r.ingredient)}</ListItemTitle>
                    <ListItemMeta>
                      <Text className="text-caption text-muted-foreground">
                        is it your <Text className="text-caption font-medium text-warning">{r.match.kind === 'check' ? r.match.item : ''}</Text>?
                      </Text>
                    </ListItemMeta>
                  </ListItemContent>
                  <ListItemTrailing className="flex-row gap-1.5">
                    <Button
                      variant="ghost"
                      size="sm"
                      onPress={() => m.sayNew(r.ingredient)}
                    >
                      <Text className="text-sm font-medium text-muted-foreground">New</Text>
                    </Button>
                    <Button
                      size="sm"
                      onPress={() => m.saySame(r)}
                    >
                      <Text className="text-sm font-medium text-primary-foreground">Same</Text>
                    </Button>
                  </ListItemTrailing>
                </ListItem>
              ))}
            </Section>
          )}

          {summary.fresh.length > 0 && (
            <Section label={`New to Groceries · ${summary.fresh.length}`}>
              {summary.fresh.map((r) => (
                <ListItem key={r.ingredient.id} className="items-center">
                  <ListItemContent>
                    <ListItemTitle>{scanFreshName(r)}</ListItemTitle>
                    <ListItemMeta>
                      <Text numberOfLines={1} className="text-caption text-muted-foreground">
                        {r.ingredient.name}
                      </Text>
                    </ListItemMeta>
                  </ListItemContent>
                  <ListItemTrailing className="flex-row items-center gap-2">
                    {canRemember && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onPress={() => m.setStaple(scanFreshName(r), true)}
                      >
                        <Text className="text-xs font-medium text-muted-foreground">Staple</Text>
                      </Button>
                    )}
                    <Switch
                      checked={m.isAdding(r.ingredient.id)}
                      onChange={(on) => m.setAdding(r.ingredient.id, on)}
                      label={`Add ${scanFreshName(r)} to the list`}
                    />
                  </ListItemTrailing>
                </ListItem>
              ))}
            </Section>
          )}

          {summary.matched.length > 0 && (
            <Section label={`Matched · ${summary.matched.length}`}>
              <View className="flex-row flex-wrap gap-1.5 p-3">
                {m.matchedShown.map((r) => (
                  <View
                    key={r.ingredient.id}
                    accessible
                    accessibilityLabel={`${r.match.kind === 'matched' ? r.match.item : ''}${scanStatusWord(r)}`}
                    className="h-7 flex-row items-center gap-1.5 rounded-full bg-muted px-2.5"
                  >
                    <View className={cn('h-1.5 w-1.5 rounded-full', scanDotClass(r))} />
                    <Text className="text-xs font-medium text-foreground">{r.match.kind === 'matched' ? r.match.item : ''}</Text>
                  </View>
                ))}
                {m.moreLabel && (
                  <Pressable onPress={m.toggleMore} accessibilityRole="button" hitSlop={8} className="h-7 justify-center px-2.5">
                    <Text className="text-xs font-medium text-muted-foreground">
                      {m.moreLabel}
                    </Text>
                  </Pressable>
                )}
              </View>
            </Section>
          )}

          {(summary.staples.length > 0 || m.editStaples) && (
            <Section label={`Staples · ${summary.staples.length}`}>
              <View className="flex-row flex-wrap gap-1.5 p-3">
                {summary.staples.map((r) => (
                  <View key={r.ingredient.id} className="h-7 justify-center rounded-full bg-muted px-2.5">
                    <Text className="text-xs font-medium text-muted-foreground">{ingredientMatchKey(r.ingredient)}</Text>
                  </View>
                ))}
                {summary.staples.length === 0 && <Text className="text-xs text-muted-foreground">None in this recipe</Text>}
              </View>
            </Section>
          )}

          {m.editStaples && canRemember && (
            <Section label="Your staples">
              <View className="flex-row flex-wrap gap-1.5 p-3">
                {staplesShown.map((name) => (
                  <View key={name} className="h-7 flex-row items-center gap-1 rounded-full bg-muted pl-2.5 pr-1">
                    <Text className="text-xs font-medium text-foreground">{name}</Text>
                    <Pressable
                      onPress={() => m.setStaple(name, false)}
                      accessibilityRole="button"
                      accessibilityLabel={`${name} is not a staple`}
                      hitSlop={10}
                      className="h-5 w-5 items-center justify-center rounded-full"
                    >
                      <X size={12} className="text-muted-foreground" />
                    </Pressable>
                  </View>
                ))}
              </View>
              <View className="px-3 pb-3">
                <Input
                  value={m.newStaple}
                  onChangeText={m.setNewStaple}
                  placeholder="Add a staple, like Rice"
                  accessibilityLabel="Add a staple"
                  maxLength={60}
                  returnKeyType="done"
                  onSubmitEditing={m.addStaple}
                />
              </View>
            </Section>
          )}

          <View className="flex-row flex-wrap items-center px-1">
            <Text className="text-caption text-muted-foreground">
              Staples never go on the list.{canRemember ? ' Your answers teach future scans. ' : ''}
            </Text>
            {canRemember && (
              <Pressable onPress={m.toggleEditStaples} accessibilityRole="button" hitSlop={10}>
                <Text className="text-caption font-medium text-primary">{m.editStaples ? 'Done with staples' : 'Edit staples'}</Text>
              </Pressable>
            )}
          </View>
        </View>
      </BottomSheetScrollView>

      <View className="px-4 pt-2">
        <Button onPress={m.finish} className="h-11 w-full rounded-xl">
          <Text className="text-sm font-semibold text-primary-foreground">
            {m.doneLabel}
          </Text>
        </Button>
      </View>
    </BottomSheet>
  );
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View className="gap-1.5">
      <Text className="px-1 text-micro-label uppercase text-muted-foreground">{label}</Text>
      <ListGroup>{children}</ListGroup>
    </View>
  );
}

