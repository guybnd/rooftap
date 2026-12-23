// HOUP-78: native port of apps/web/src/components/preliminary-score.tsx — a
// group's rough "worth revisiting?" star rating (1-10) for an apartment,
// separate from the full checklist score. Exports the compact average+count
// pill, the current user's star input (writes straight to
// apartment_preliminary_scores, mirroring the web original's exact upsert
// shape: delete on null / update on an existing row / insert otherwise), and
// a detail card combining both with the rest of the group's ratings.
//
// The web original's hover-preview star state has no touch equivalent —
// dropped; a press commits immediately with an optimistic local highlight
// while the write is in flight. `PreliminaryScoreDetail` reuses
// `PreliminaryScoreInput` for "your rating" instead of duplicating the star
// row a second time (the web original duplicates the whole handler).
import {
  averageScoreText,
  preliminaryScoreSummary,
  scoreToneClass,
  useMyPreliminaryScore,
  type PreliminaryScorePillProps,
  type ScoreStarsProps,
  type PreliminaryScoreInputProps,
  type PreliminaryScoreDetailProps,
} from '@homeup/core';
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { Star } from '@homeup/ui/src/icons';
import { Card, Text, cn } from '@homeup/ui';
import { getCurrentSupabaseClient } from '@/lib/supabase-client';
import { useDataCache } from '@/lib/data-cache';

// Hearth v2 pass (H2): the average is a state, so its hue tints the value and
// star only, never a filled block (was a solid status pill). Mirrors web.
export function PreliminaryScorePill({ averageScore, count, overlay = false }: PreliminaryScorePillProps) {
  const display = averageScoreText(averageScore);
  const tone = scoreToneClass(averageScore);
  return (
    <View
      accessibilityLabel={`Average ${display} of 10 from ${count} rating${count !== 1 ? 's' : ''}`}
      className={cn('flex-row items-center gap-1 self-start rounded-full', overlay && 'bg-background/85 px-2.5 py-1 shadow-sm')}
    >
      <Star size={14} fill="currentColor" className={tone} />
      <Text className={cn('text-sm font-semibold tabular-nums', tone)} style={{ fontVariant: ['tabular-nums'] }}>
        {display}
      </Text>
      <Text className="text-xs font-medium text-muted-foreground">/10</Text>
      {count > 1 && <Text className="text-xs font-medium text-muted-foreground">({count})</Text>}
    </View>
  );
}

function ScoreStars({ value, onChange, disabled, max = 10 }: ScoreStarsProps) {
  return (
    <View className="flex-row items-center gap-0.5">
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => {
        const filled = value !== null && n <= value;
        return (
          <Pressable
            key={n}
            disabled={disabled}
            onPress={() => onChange(n === value ? null : n)}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel={`Rate ${n} out of ${max}`}
            className={cn('p-1', disabled && 'opacity-50')}
          >
            <Star
              size={16}
              fill={filled ? 'currentColor' : 'none'}
              className={filled ? 'text-warning' : 'text-muted-foreground/30'}
            />
          </Pressable>
        );
      })}
      {value !== null && (
        <Text
          className={cn('ml-1.5 text-sm font-semibold tabular-nums', scoreToneClass(value))}
          style={{ fontVariant: ['tabular-nums'] }}
        >
          {value}/10
        </Text>
      )}
    </View>
  );
}

export function PreliminaryScoreInput({ apartmentId, scores }: PreliminaryScoreInputProps) {
  const { refresh, currentUserId } = useDataCache();
  const mine = useMyPreliminaryScore({ apartmentId, scores, currentUserId, getClient: getCurrentSupabaseClient, refresh });
  return <ScoreStars value={mine.value} onChange={mine.rate} disabled={mine.saving} />;
}

export function PreliminaryScoreDetail({ apartmentId, scores }: PreliminaryScoreDetailProps) {
  const { currentUserId, memberProfiles } = useDataCache();
  const { average, others } = preliminaryScoreSummary(scores, currentUserId, memberProfiles);

  return (
    <Card className="gap-3 rounded-3xl p-4">
      <View className="flex-row items-center justify-between">
        <View className="flex-row items-center gap-1.5">
          <Star size={16} className="text-muted-foreground" />
          <Text className="font-heading text-title text-foreground">Preliminary score</Text>
        </View>
        {average !== null && <PreliminaryScorePill averageScore={average} count={scores.length} />}
      </View>

      <View className="gap-1.5">
        <Text className="text-xs text-muted-foreground">Your rating</Text>
        <PreliminaryScoreInput apartmentId={apartmentId} scores={scores} />
      </View>

      {others.length > 0 && (
        <View className="gap-2 border-t border-border/60 pt-3">
          <Text className="text-xs text-muted-foreground">Group ratings</Text>
          {others.map((s) => {
            return (
              <View key={s.id} className="flex-row items-center gap-2">
                <View className="h-5 w-5 items-center justify-center rounded-full bg-muted">
                  <Text className="text-[10px] font-medium uppercase text-muted-foreground">{s.name.charAt(0)}</Text>
                </View>
                <Text numberOfLines={1} className="flex-1 text-sm text-muted-foreground">
                  {s.name}
                </Text>
                <Text
                  className={cn('text-sm font-semibold tabular-nums', scoreToneClass(s.score))}
                  style={{ fontVariant: ['tabular-nums'] }}
                >
                  {s.score}/10
                </Text>
              </View>
            );
          })}
        </View>
      )}
    </Card>
  );
}
