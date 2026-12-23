// HOUP-894 (row comments, badge B): the line under a row with comments, phone
// side. The newest comment ("Noa: Monday works"), pink with a dot while it has
// comments you have not opened, grey with "+N" once read. A tap opens the
// item's comments sheet. Web twin: apps/web/src/components/comment-line.tsx.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { COMMENT_LOOK, type CommentLineProps } from '@homeup/core';
import { Text } from './text';
import { cn } from '../lib/cn';
import { PopOffBlock, usePopBlockIconInk } from '../theme/pop-ink';
import * as haptics from '../lib/haptics';

export function CommentLine({ name, text, more, unread, onOpen, className }: CommentLineProps) {
  // On a bright block the grey is solid, so the block's colour does not show through under light words.
  const readFill = usePopBlockIconInk() ? 'bg-muted' : 'bg-muted/60';
  return (
    <Pressable
      onPress={() => {
        haptics.select();
        onOpen();
      }}
      accessibilityRole="button"
      accessibilityLabel={`${unread ? 'New comment. ' : ''}${name}: ${text}. Open comments`}
      className={cn('mt-1.5 flex-row items-center', unread ? 'border-foreground bg-card' : cn('border-transparent', readFill), className)}
      style={{ gap: 7, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 10, borderWidth: 1.5 }}
    >
      <PopOffBlock>
        {unread && (
          <View
            pointerEvents="none"
            className="absolute inset-0"
            style={{ backgroundColor: COMMENT_LOOK.lineFill, borderRadius: 8.5 }}
          />
        )}
        <View
          className="items-center justify-center rounded-full border-foreground bg-muted"
          style={{ width: COMMENT_LOOK.avatar, height: COMMENT_LOOK.avatar, borderWidth: 1.5 }}
        >
          <Text className="text-[10px] font-extrabold uppercase text-foreground">{name.charAt(0)}</Text>
        </View>
        <Text className={cn('flex-1 text-[12.5px] text-foreground', unread && 'font-bold')} numberOfLines={1}>
          <Text className="font-bold">{name}:</Text> {text}
        </Text>
        {unread ? (
          <View
            className="rounded-full border-foreground"
            style={{ width: 9, height: 9, borderWidth: 1.5, backgroundColor: COMMENT_LOOK.pink }}
          />
        ) : more > 0 ? (
          <Text className="text-[11px] text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
            +{more}
          </Text>
        ) : null}
      </PopOffBlock>
    </Pressable>
  );
}
