// Insurance: the covers a household might be missing (core coverGaps). Each
// one is a suggestion: Add opens the form for it, "Not for us" stores that
// and it never comes back. Covers skipped before can be brought back here.
// Web twin: apps/web/src/app/insurance/gaps-sheet.tsx.
import * as React from 'react';
import { View } from 'react-native';
import { Info } from '@homeup/ui/src/icons';
import { BottomSheet, BottomSheetScrollView, Button, ListGroup, ListItem, ListItemContent, ListItemTitle, ListItemTrailing, Text, toast } from '@homeup/ui';
import { INSURANCE_ADVICE_NOTE, type InsuranceApi, type InsuranceKind } from '@homeup/core';

export function GapsSheet({
  open,
  onOpenChange,
  api,
  onAdd,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  api: InsuranceApi;
  onAdd: (kind: InsuranceKind) => void;
}) {
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} className="pb-4">
      <BottomSheetScrollView contentContainerClassName="gap-4 px-4 pb-6">
        <View>
          <Text className="font-heading text-lg font-semibold text-foreground">Covers you might be missing</Text>
          <Text className="text-sm text-muted-foreground">Most homes weigh these up. Skip any that do not fit yours.</Text>
        </View>
        {api.gaps.length === 0 ? (
          <Text className="text-sm text-muted-foreground">Nothing left to look at.</Text>
        ) : (
          <ListGroup>
            {api.gaps.map((g) => (
              <ListItem key={g.id}>
                <ListItemContent>
                  <ListItemTitle>{g.label}</ListItemTitle>
                  <Text className="text-caption text-muted-foreground">{g.note ? `${g.why}. ${g.note}.` : `${g.why}.`}</Text>
                  <View className="mt-2 flex-row gap-2">
                    <Button size="sm" className="rounded-full" onPress={() => onAdd(g.addKind)}>
                      <Text className="text-sm font-medium text-primary-foreground">Add it</Text>
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      className="rounded-full"
                      onPress={() => {
                        const undo = api.skip(g);
                        toast.message(`${g.label} skipped`, { duration: 4000, action: { label: 'Undo', onPress: undo } });
                      }}
                    >
                      <Text className="text-sm font-medium text-secondary-foreground">Not for us</Text>
                    </Button>
                  </View>
                </ListItemContent>
              </ListItem>
            ))}
          </ListGroup>
        )}
        {api.skipped.length > 0 && (
          <View className="gap-2">
            <Text className="px-1 text-sm font-medium text-muted-foreground">Skipped</Text>
            <ListGroup>
              {api.skipped.map((s) => (
                <ListItem key={s.id}>
                  <ListItemContent>
                    <ListItemTitle>{s.title}</ListItemTitle>
                  </ListItemContent>
                  <ListItemTrailing>
                    <Button size="sm" variant="ghost" onPress={() => api.unskip(s.id)}>
                      <Text className="text-sm font-medium text-foreground">Bring back</Text>
                    </Button>
                  </ListItemTrailing>
                </ListItem>
              ))}
            </ListGroup>
          </View>
        )}
        <View className="flex-row gap-2 px-1">
          <Info size={14} className="mt-0.5 shrink-0 text-muted-foreground" />
          <Text className="min-w-0 flex-1 text-xs text-muted-foreground">{INSURANCE_ADVICE_NOTE}</Text>
        </View>
      </BottomSheetScrollView>
    </BottomSheet>
  );
}
