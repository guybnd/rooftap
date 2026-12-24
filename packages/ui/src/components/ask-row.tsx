// "Ask Rooftap: <what you typed>" under a search field (HOUP-1133, Guy's pick
// ask A of Dec 23 2026): the words go to the Assistant. One bright row over
// the results. Web twin: apps/web components/ui/ask-row.tsx.
import * as React from 'react';
import { ACCENT_WASH, POP_DROPS } from '@homeup/core';
import { ChevronRight, Sparkles } from '../icons';
import { cn } from '../lib/cn';
import { PopPressable } from '../primitives/pop-press';
import { usePopPage } from '../theme/sketch';
import { useThemeMaterial } from '../theme/theme-provider';
import { useStickerStyle } from './sticker';
import { Text } from './text';

const CORNERS = { borderTopLeftRadius: 16, borderTopRightRadius: 19, borderBottomRightRadius: 15, borderBottomLeftRadius: 18 } as const;
const BOX = { minHeight: 46, paddingHorizontal: 12, paddingVertical: 10, gap: 11, marginBottom: POP_DROPS.l[1], ...CORNERS } as const;

/** `onClear` empties the field: asked words are not a search, and left there the page says that nothing matches. */
export function AskRow({ text, onAsk, onClear }: { text: string; onAsk: (text: string) => void; onClear: () => void }) {
  const { pop, look } = useThemeMaterial();
  const { tints } = usePopPage();
  const sticker = useStickerStyle({ fill: tints.main, drop: pop ? 'l' : 'none', line: pop ? undefined : 0, shape: CORNERS });
  const style = React.useMemo(() => [BOX, pop ? sticker : null], [pop, sticker]);
  const words = text.trim();
  if (!words) return null;
  const ask = () => {
    onAsk(words);
    onClear();
  };
  const ink = pop ? { color: look.ink } : { className: ACCENT_WASH.text };
  return (
    <PopPressable
      onPress={ask}
      accessibilityRole="button"
      accessibilityLabel={`Ask Rooftap: ${words}`}
      className={pop ? 'flex-row items-center' : cn('flex-row items-center active:bg-primary/25', ACCENT_WASH.box)}
      style={style}
    >
      <Sparkles size={19} {...ink} />
      <Text numberOfLines={1} className={cn('min-w-0 flex-1 font-semibold', !pop && ACCENT_WASH.text)} style={[{ fontSize: 14.5 }, pop ? { color: look.ink } : null]}>
        Ask Rooftap: {words}
      </Text>
      <ChevronRight size={19} {...ink} />
    </PopPressable>
  );
}
