// HOUP-120: native port of apps/web/src/components/ui/drag-number-field.tsx —
// a horizontal drag-to-adjust numeric field with tap-to-type-exact-value
// fallback. Web hand-rolls pointer tracking (pointerdown/move/up, a 4px
// tap-vs-drag threshold) because the browser gives no gesture primitive; on
// native, react-native-gesture-handler's `Gesture.Pan` (mirrors
// `swipe-actions.tsx`'s pattern) owns the tracking, and a below-threshold
// release opens the type-exact-value TextInput instead of committing a drag.
//
// Tap-to-type is its own `Gesture.Tap` raced against the pan (Guy,
// 2026-10-21: a cost's Amount could only be dragged). The pan's `onEnd` only
// runs once the pan has activated, i.e. after it moved past TAP_SLOP_PX, so
// the old "short release in onEnd" check never saw a tap.
import * as React from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-reanimated';
import { MoveHorizontal } from '../icons';
import { cn } from '../lib/cn';
import { useLatestCallback } from '../lib/use-latest-callback';
import { useRowState } from '../lib/use-row-state';
import { useSheetDismissBlock } from './bottom-sheet';
import { dragNumberText, dragNumberValue } from '@homeup/core';

export interface DragNumberFieldProps {
  value: number | null;
  onChange: (value: number | null) => void;
  step?: number;
  min?: number;
  max?: number;
  /** Decimal places. Default 0. */
  precision?: number;
  /** Drop trailing ".00" when displaying. Default false. */
  trimTrailingZeros?: boolean;
  prefix?: string;
  suffix?: string;
  placeholder?: string;
  /** Committing an empty edit yields null instead of 0. Default true. */
  allowEmpty?: boolean;
  /** HOUP-224: hides the drag-affordance icon — for compact inline-row use (e.g. a grocery row's qty/price chip) where the icon competes with denser row content. Default false (shows it, matching the existing form-field usage). */
  hideIcon?: boolean;
  accessibilityLabel?: string;
  className?: string;
  /** Classes for the resting value text (e.g. a muted price in a row). Tabular numbers always. */
  textClassName?: string;
  /** The row's item, for a field in a list row: another item in the same cell closes it with nothing saved (useRowState). */
  rowId?: string;
}

const DRAG_PX = 10; // px of horizontal drag per one `step` change
const TAP_SLOP_PX = 4;

function clampRound(n: number, min: number, max: number, precision: number): number {
  const clamped = Math.max(min, Math.min(max, n));
  const factor = 10 ** precision;
  return Math.round(clamped * factor) / factor;
}

export function DragNumberField({
  value,
  onChange,
  step = 1,
  min = 0,
  max = Number.MAX_SAFE_INTEGER,
  precision = 0,
  trimTrailingZeros = false,
  prefix,
  suffix,
  placeholder = '–',
  allowEmpty = true,
  hideIcon = false,
  accessibilityLabel,
  className,
  textClassName,
  rowId,
}: DragNumberFieldProps) {
  const [editing, setEditing] = useRowState(rowId, false);
  const [draft, setDraft] = React.useState('');
  const inputRef = React.useRef<TextInput>(null);
  const startValueRef = React.useRef(value ?? 0);
  const lastEmittedRef = React.useRef<number | null>(value);

  const enterEdit = React.useCallback(() => {
    setDraft(value != null ? dragNumberText(value, precision, trimTrailingZeros) : '');
    setEditing(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setEditing is the row's (useRowState)
  }, [value, precision, trimTrailingZeros, rowId]);

  const commitDraft = React.useCallback(() => {
    const next = dragNumberValue(draft, value, { min, max, precision, trim: trimTrailingZeros, allowEmpty });
    if (next !== value) onChange(next);
    setEditing(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setEditing is the row's (useRowState)
  }, [draft, value, trimTrailingZeros, allowEmpty, min, max, precision, onChange, rowId]);

  const applyDelta = React.useCallback(
    (deltaSteps: number) => {
      const next = clampRound(startValueRef.current + deltaSteps * step, min, max, precision);
      if (next !== lastEmittedRef.current) {
        lastEmittedRef.current = next;
        onChange(next);
      }
    },
    [step, min, max, precision, onChange]
  );

  const onDragStart = React.useCallback(() => {
    startValueRef.current = value ?? 0;
    lastEmittedRef.current = value;
  }, [value]);

  // HOUP-275: a diagonal drag can push dy past the sheet's activeOffsetY(12)
  // before dx clears failOffsetX([-16, 16]), letting the sheet's dismiss pan
  // activate under the user's finger — see useSheetDismissBlock's contract in
  // bottom-sheet.tsx. No-op outside a sheet.
  // The handlers change with the value and the caller's onChange: the
  // gestures call the latest ones, so they are built again only on editing.
  const dragStart = useLatestCallback(onDragStart);
  const dragDelta = useLatestCallback(applyDelta);
  const edit = useLatestCallback(enterEdit);
  const pan = useSheetDismissBlock(
    React.useMemo(
      () =>
        Gesture.Pan()
          .enabled(!editing)
          .activeOffsetX([-TAP_SLOP_PX, TAP_SLOP_PX])
          .failOffsetY([-12, 12])
          .onStart(() => {
            'worklet';
            runOnJS(dragStart)();
          })
          .onUpdate((event) => {
            'worklet';
            const deltaSteps = Math.round(event.translationX / DRAG_PX);
            runOnJS(dragDelta)(deltaSteps);
          }),
      [editing, dragStart, dragDelta]
    )
  );
  const gesture = React.useMemo(() => {
    const tap = Gesture.Tap()
      .enabled(!editing)
      .maxDistance(TAP_SLOP_PX * 2)
      .onEnd((_event, success) => {
        'worklet';
        if (success) runOnJS(edit)();
      });
    return Gesture.Race(pan, tap);
  }, [editing, pan, edit]);

  if (editing) {
    return (
      <View
        className={cn(
          'h-8 flex-row items-center gap-1 rounded-lg border border-ring bg-background px-2.5',
          className
        )}
      >
        {!!prefix && <Text className="text-body text-muted-foreground">{prefix}</Text>}
        <TextInput
          ref={inputRef}
          value={draft}
          onChangeText={setDraft}
          onBlur={commitDraft}
          onSubmitEditing={commitDraft}
          keyboardType="decimal-pad"
          autoFocus
          selectTextOnFocus
          accessibilityLabel={accessibilityLabel}
          className="flex-1 text-body text-foreground"
        />
        {!!suffix && <Text className="text-body text-muted-foreground">{suffix}</Text>}
      </View>
    );
  }

  const display = value != null ? `${prefix ?? ''}${dragNumberText(value, precision, trimTrailingZeros)}${suffix ? ` ${suffix}` : ''}` : placeholder;

  return (
    <GestureDetector gesture={gesture}>
      <Pressable
        accessibilityRole="adjustable"
        accessibilityLabel={accessibilityLabel}
        accessibilityValue={{ min, max, now: value ?? undefined }}
        className={cn(
          'h-8 flex-row items-center justify-between gap-1.5 rounded-lg border border-input bg-transparent px-2.5',
          className
        )}
      >
        <Text
          className={cn('text-body', value != null ? 'text-foreground' : 'text-muted-foreground', textClassName)}
          style={{ fontVariant: ['tabular-nums'] }}
        >
          {display}
        </Text>
        {!hideIcon && <MoveHorizontal size={13} className="shrink-0 text-muted-foreground" />}
      </Pressable>
    </GestureDetector>
  );
}
