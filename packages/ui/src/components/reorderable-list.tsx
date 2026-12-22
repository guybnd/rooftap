// HOUP-129: universal long-press drag-to-reorder primitive, built on the
// existing gesture-handler + reanimated stack the app already hand-rolls its
// gesture primitives on (swipe-actions.tsx, drag-number-field.tsx) — no new
// dependency (react-native-draggable-flatlist lags Reanimated 4).
//
// Each row is wrapped whole (not just a handle icon) in a single `Pan`
// gesture configured with `activateAfterLongPress`: RNGH won't claim the
// touch from the surrounding ScrollView until the hold completes, so normal
// page scrolling is untouched outside a deliberate long-press-and-drag. This
// is only safe because consumers render `ReorderableList` in a mode where
// competing row gestures (tap-to-edit, swipe, long-press-to-edit) are
// already suppressed — see setup-item-card.tsx's `reorderMode` prop.
//
// Reused by HOUP-95 (Groceries in-aisle reorder) — keep this list-agnostic;
// no Setup/Groceries specifics belong here.
import * as React from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { ListGroup } from './list-item';
import { tick, commit } from '../lib/haptics';
import { useLatestCallback } from '../lib/use-latest-callback';

const LONG_PRESS_MS = 250;
const SHIFT_DURATION_MS = 150;
const DROP_DURATION_MS = 200;

export interface ReorderableListProps<T> {
  data: T[];
  keyExtractor: (item: T) => string;
  renderItem: (item: T, dragging: boolean) => React.ReactNode;
  onReorder: (nextOrderedIds: string[]) => void;
  disabled?: boolean;
  className?: string;
  /** Passed to ListGroup: false drops its card border and shadow, for a list
   *  that sits as an inset fill inside a panel that owns the border (H4). */
  bordered?: boolean;
  /** 'plain' renders the rows bare, for a list that sits inside a card the screen draws. */
  container?: 'group' | 'plain';
}

export function ReorderableList<T>({ data, keyExtractor, renderItem, onReorder, disabled, className, bordered, container = 'group' }: ReorderableListProps<T>) {
  const idsRef = React.useRef<string[]>([]);
  idsRef.current = data.map(keyExtractor);

  const rowHeight = useSharedValue(0);
  // Each row's own height, so rows of different heights (wrapped text) still
  // drop where the finger is. rowHeight stays the fallback for a row not yet laid out.
  const heights = useSharedValue<number[]>([]);
  const draggedIndex = useSharedValue(-1);
  const targetIndex = useSharedValue(-1);
  const translateY = useSharedValue(0);
  const [draggingId, setDraggingId] = React.useState<string | null>(null);

  const onRowLayout = React.useCallback(
    (index: number, e: LayoutChangeEvent) => {
      const h = e.nativeEvent.layout.height;
      if (rowHeight.value === 0) rowHeight.value = h;
      const next = [...heights.value];
      next[index] = h;
      heights.value = next;
    },
    [rowHeight, heights]
  );

  const handleDrop = React.useCallback(
    (from: number, to: number) => {
      if (from < 0 || to < 0 || from === to) return;
      const next = [...idsRef.current];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      onReorder(next);
    },
    [onReorder]
  );

  const rows = data.map((item, index) => {
        const id = keyExtractor(item);
        return (
          <ReorderableRow
            key={id}
            index={index}
            total={data.length}
            disabled={!!disabled}
            rowHeight={rowHeight}
            heights={heights}
            draggedIndex={draggedIndex}
            targetIndex={targetIndex}
            translateY={translateY}
            onLayout={(e) => onRowLayout(index, e)}
            onDragStart={() => setDraggingId(id)}
            onDragEnd={() => setDraggingId(null)}
            onDrop={handleDrop}
          >
            {renderItem(item, draggingId === id)}
          </ReorderableRow>
        );
      });
  if (container === 'plain') return <View className={className}>{rows}</View>;
  return (
    // Every row shows: a drag needs each row's place to land on, so the list is never cut.
    <ListGroup className={className} bordered={bordered} cap={false}>
      {rows}
    </ListGroup>
  );
}

interface ReorderableRowProps {
  index: number;
  total: number;
  disabled: boolean;
  rowHeight: SharedValue<number>;
  heights: SharedValue<number[]>;
  draggedIndex: SharedValue<number>;
  targetIndex: SharedValue<number>;
  translateY: SharedValue<number>;
  onLayout: (e: LayoutChangeEvent) => void;
  onDragStart: () => void;
  onDragEnd: () => void;
  onDrop: (from: number, to: number) => void;
  children: React.ReactNode;
}

function ReorderableRow({
  index,
  total,
  disabled,
  rowHeight,
  heights,
  draggedIndex,
  targetIndex,
  translateY,
  onLayout,
  onDragStart,
  onDragEnd,
  onDrop,
  children,
}: ReorderableRowProps) {
  // The list passes fresh callbacks: the gesture calls the latest ones, so
  // each row builds it again only when its place or the list changes.
  const dragStart = useLatestCallback(onDragStart);
  const drop = useLatestCallback(onDrop);
  const dragEnd = useLatestCallback(onDragEnd);
  const pan = React.useMemo(
    () =>
      Gesture.Pan()
        .enabled(!disabled)
        .activateAfterLongPress(LONG_PRESS_MS)
        .onStart(() => {
          'worklet';
          draggedIndex.value = index;
          targetIndex.value = index;
          runOnJS(commit)();
          runOnJS(dragStart)();
        })
        .onUpdate((event) => {
          'worklet';
          translateY.value = event.translationY;
          const hs = heights.value;
          const fallback = rowHeight.value || 1;
          // Walk past each neighbour once the row has crossed its middle.
          let clamped = index;
          let passed = 0;
          if (event.translationY > 0) {
            for (let k = index + 1; k < total; k++) {
              const h = hs[k] || fallback;
              if (event.translationY > passed + h / 2) clamped = k;
              else break;
              passed += h;
            }
          } else {
            for (let k = index - 1; k >= 0; k--) {
              const h = hs[k] || fallback;
              if (-event.translationY > passed + h / 2) clamped = k;
              else break;
              passed += h;
            }
          }
          if (clamped !== targetIndex.value) {
            targetIndex.value = clamped;
            runOnJS(tick)();
          }
        })
        .onEnd(() => {
          'worklet';
          const from = draggedIndex.value;
          const to = targetIndex.value;
          draggedIndex.value = -1;
          targetIndex.value = -1;
          translateY.value = withTiming(0, { duration: DROP_DURATION_MS });
          runOnJS(commit)();
          runOnJS(drop)(from, to);
          runOnJS(dragEnd)();
        }),
    [disabled, index, total, rowHeight, heights, draggedIndex, targetIndex, translateY, dragStart, drop, dragEnd]
  );

  const style = useAnimatedStyle(() => {
    if (draggedIndex.value === index) {
      return {
        transform: [{ translateY: translateY.value }],
        zIndex: 10,
        elevation: 8,
        opacity: 0.96,
      };
    }
    const d = draggedIndex.value;
    const t = targetIndex.value;
    let shift = 0;
    if (d !== -1 && t !== -1 && d !== t) {
      const moved = heights.value[d] || rowHeight.value;
      if (d < t && index > d && index <= t) shift = -moved;
      else if (d > t && index >= t && index < d) shift = moved;
    }
    return {
      transform: [{ translateY: withTiming(shift, { duration: SHIFT_DURATION_MS }) }],
      zIndex: 0,
      elevation: 0,
      opacity: 1,
    };
  });

  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={style} onLayout={onLayout}>
        {children}
      </Animated.View>
    </GestureDetector>
  );
}
