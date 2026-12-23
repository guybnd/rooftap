// The goal status under a spend bar, a dot per line (core goalStatus): the
// Costs hero and Home's Budget space. Web twin:
// apps/web/src/app/costs/goal-status.tsx.
import { View } from 'react-native';
import { Text, cn } from '@homeup/ui';
import type { GoalStatusLine } from '@homeup/core';
import { GOAL_STATUS_DOT_CLASS } from '@homeup/core';

const TABULAR = { fontVariant: ['tabular-nums' as const] };

export function GoalStatusLines({ lines }: { lines: readonly GoalStatusLine[] }) {
  return (
    <View className="gap-1 pt-0.5">
      {lines.map((l, i) => (
        <View key={i} className="flex-row items-center gap-2">
          <View className={cn('h-2 w-2 rounded-full', GOAL_STATUS_DOT_CLASS[l.tone])} />
          <Text className="flex-1 text-sm font-semibold text-foreground" style={TABULAR}>
            {l.lead}
            {l.detail ? <Text className="text-sm font-normal text-muted-foreground">{` ${l.detail}`}</Text> : null}
          </Text>
        </View>
      ))}
    </View>
  );
}
