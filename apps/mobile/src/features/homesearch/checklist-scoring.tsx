// HOUP-78: native port of apps/web/src/components/checklist-scoring.tsx —
// per-apartment scoring against the group's checklist: overall ScoreBadge,
// progress bar, category-grouped items, tap-to-cycle response
// null -> true -> false -> null, dealbreaker/bonus badges, weight bars.
//
// The answers and the score come from core useChecklistScoring.
//
// The web original's pointer-drag swipe-left/right (set true/false directly)
// has no native equivalent worth the gesture-handler/ScrollView conflict
// risk inside a parent scroll — dropped in favor of tap-to-cycle alone,
// which already reaches every state (null -> true -> false -> null).
//
// Hearth v2 pass (mirrors web): Title-step heading; the answered count is a
// caption with a local 52px meter (H3: no edge-to-edge status bars); each
// category is a micro label with its pass count and local meter over one
// ListGroup; an item's type is a meta word ("Dealbreaker", "Bonus"; required
// is the silent default) instead of a 0.65rem chip (T4, PC1); state is the
// glyph's tint, never a row fill.
import * as React from 'react';
import { View } from 'react-native';
import { AlertTriangle, CheckCircle2, Circle, ClipboardCheck, ShieldAlert, Sparkles, XCircle } from '@homeup/ui/src/icons';
import {
  Text,
  ListGroup,
  ListItem,
  ListItemContent,
  ListItemLeading,
  ListItemTitle,
  ListItemTrailing,
  cn, MeterTrack } from '@homeup/ui';
import { useChecklistScoring, SCORING_FILL_CLASS, type ChecklistAnswer, type ChecklistItem, type ChecklistScoringProps } from '@homeup/core';
import { ScoreBadge } from './score-badge';

export function ChecklistScoring({ apartmentId, items }: ChecklistScoringProps) {
  const { score, dealbreakerLabel, categories, progress, cycle } = useChecklistScoring(apartmentId, items);

  if (items.length === 0) {
    return (
      <View className="items-center py-8">
        <Text className="text-center text-sm text-muted-foreground">
          No checklist items yet. Add items in the Checklist page to start scoring.
        </Text>
      </View>
    );
  }

  return (
    <View className="gap-4">
      <View className="gap-1">
        <View className="flex-row items-center justify-between gap-2">
          <View className="flex-row items-center gap-2">
            <ClipboardCheck size={16} className="text-muted-foreground" />
            <Text className="text-title text-foreground">Checklist</Text>
          </View>
          {score && (
            <View className="flex-row items-center gap-3">
              {dealbreakerLabel && (
                <View className="flex-row items-center gap-1">
                  <AlertTriangle size={14} className="text-destructive" />
                  <Text className="text-xs font-medium text-destructive">
                    {dealbreakerLabel}
                  </Text>
                </View>
              )}
              <ScoreBadge percentage={score.percentage} hasDealbreakers={!!dealbreakerLabel} size="sm" />
            </View>
          )}
        </View>
        <View className="flex-row items-center gap-2">
          <Text className="text-xs text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
            {progress.answered} of {progress.total} answered
          </Text>
          <LocalMeter percent={progress.percent} fillClassName="bg-success" />
        </View>
      </View>

      <View className="gap-5">
        {categories.map((category) => {
          return (
            <View key={category.name} className="gap-2">
              <View className="flex-row items-center justify-between gap-2 px-1">
                <Text className="text-micro-label uppercase text-muted-foreground">{category.name}</Text>
                <View className="flex-row items-center gap-2">
                  <Text className="text-xs text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
                    {category.yes} of {category.rows.length} pass
                  </Text>
                  <LocalMeter
                    percent={category.percent}
                    fillClassName={SCORING_FILL_CLASS[category.tone]}
                  />
                </View>
              </View>

              <ListGroup>
                {category.rows.map(({ item, answer: value, triggered }) => {
                  return (
                    <ListItem
                      key={item.id}
                      onPress={() => cycle(item.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`${item.label}: ${value === true ? 'yes' : value === false ? 'no' : 'unanswered'}`}
                    >
                      <ListItemLeading>
                        <ResponseIcon value={value} triggered={triggered} />
                      </ListItemLeading>

                      <ListItemContent>
                        <ListItemTitle
                          className={cn(
                            triggered && 'text-destructive',
                            value === null && 'text-muted-foreground'
                          )}
                        >
                          {item.label}
                        </ListItemTitle>
                        <ItemTypeMeta item={item} triggered={triggered} />
                      </ListItemContent>

                      <ListItemTrailing className="gap-2">
                        <LocalMeter
                          percent={(item.weight / 10) * 100}
                          fillClassName={triggered ? 'bg-destructive' : value === true ? 'bg-success' : 'bg-foreground/30'}
                        />
                        <Text className="w-4 text-right text-xs text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
                          {item.weight}
                        </Text>
                      </ListItemTrailing>
                    </ListItem>
                  );
                })}
              </ListGroup>
            </View>
          );
        })}
      </View>
    </View>
  );
}

/** H3: a local meter, ~52px inline and 3px tall. */
function LocalMeter({ percent, fillClassName }: { percent: number; fillClassName: string }) {
  return (
    <MeterTrack className="h-[3px] w-[52px] overflow-hidden rounded-full bg-muted">
      <View
        className={cn('h-full rounded-full', fillClassName)}
        style={{ width: `${Math.max(0, Math.min(100, percent))}%` }}
      />
    </MeterTrack>
  );
}

function ResponseIcon({ value, triggered }: { value: ChecklistAnswer; triggered: boolean }) {
  if (value === true) return <CheckCircle2 size={18} className="text-success" />;
  if (value === false) return <XCircle size={18} className={triggered ? 'text-destructive' : 'text-muted-foreground'} />;
  return <Circle size={18} className="text-muted-foreground/40" />;
}

function ItemTypeMeta({ item, triggered }: { item: ChecklistItem; triggered: boolean }) {
  if (item.is_dealbreaker) {
    return (
      <View className="mt-0.5 flex-row items-center gap-1">
        <ShieldAlert size={12} className={triggered ? 'text-destructive' : 'text-muted-foreground'} />
        <Text className={cn('text-xs', triggered ? 'font-medium text-destructive' : 'text-muted-foreground')}>
          Dealbreaker
        </Text>
      </View>
    );
  }
  if (item.is_bonus) {
    return (
      <View className="mt-0.5 flex-row items-center gap-1">
        <Sparkles size={12} className="text-muted-foreground" />
        <Text className="text-xs text-muted-foreground">Bonus</Text>
      </View>
    );
  }
  return null;
}
