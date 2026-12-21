// Waiting on (HOUP-837, pick 3 B): the yellow sticker on a waiting to-do's
// row, "Waiting on Mira · 9 days". Mock: 24px high, 9px side padding, 2px
// ink border, full round, 600 12px, sun fill, a clock. Web twin:
// apps/web/src/components/waiting/waiting-sticker.tsx.
import { View } from 'react-native';
import { Clock } from '@homeup/ui/src/icons';
import { Text, useHueFill } from '@homeup/ui';

export function WaitingSticker({ label }: { label: string }) {
  const { fill, ink } = useHueFill('sun');
  return (
    <View
      className="mt-1 h-6 flex-row items-center self-start rounded-full border-2 border-foreground"
      style={{ backgroundColor: fill, paddingHorizontal: 9, columnGap: 5, maxWidth: '100%' }}
    >
      <Clock size={14} color={ink} strokeWidth={2.2} />
      <Text numberOfLines={1} className="text-xs font-semibold" style={{ color: ink }}>
        {label}
      </Text>
    </View>
  );
}
