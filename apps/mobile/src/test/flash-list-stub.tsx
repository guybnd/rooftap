// FlashList for screen tests: renders every row with no virtualisation, plus
// the header, footer and empty slots, the way a short list shows on a phone.
import * as React from 'react';
import { View } from 'react-native';
import { isLeaving } from '@homeup/core';

type Slot = React.ComponentType | React.ReactElement | null | undefined;

function slot(s: Slot) {
  if (!s) return null;
  if (React.isValidElement(s)) return s;
  const C = s as React.ComponentType;
  return <C />;
}

interface Props<T> {
  data?: readonly T[] | null;
  renderItem?: (info: { item: T; index: number; target: string; extraData?: unknown }) => React.ReactNode;
  keyExtractor?: (item: T, index: number) => string;
  ListHeaderComponent?: Slot;
  ListFooterComponent?: Slot;
  ListEmptyComponent?: Slot;
  extraData?: unknown;
  CellRendererComponent?: React.ComponentType<{ index: number; style: { top: number }; children: React.ReactNode }>;
}

/** Where the stub says its rows are, and what it was asked: `scrolledTo` the last offset, `pushed` how often new rows may push the page down (PageList). `cells` draws the list's own cells too, which are left out so a budget counts the rows. */
export const LIST_STUB = { head: 200, row: 80, width: 360, window: 700, scrolled: 0, scrolledTo: null as number | null, pushed: 0, cells: false };

function FlashListStub<T>(props: Props<T>, ref: React.Ref<unknown>) {
  React.useImperativeHandle(ref, () => ({
    scrollToIndex: () => {},
    scrollToOffset: ({ offset }: { offset: number }) => void (LIST_STUB.scrolledTo = offset),
    scrollToEnd: () => {},
    prepareForLayoutAnimationRender: () => void (LIST_STUB.pushed += 1),
    // Rows of one height under the header, for a test that touches a place in the list.
    getLayout: (index: number) => ({ x: 0, y: index * LIST_STUB.row, width: LIST_STUB.width, height: LIST_STUB.row }),
    getFirstItemOffset: () => LIST_STUB.head,
    getAbsoluteLastScrollOffset: () => LIST_STUB.scrolled,
    getNativeScrollRef: () => null,
    getChildContainerDimensions: () => ({ width: LIST_STUB.width, height: (props.data?.length ?? 0) * LIST_STUB.row }),
    getWindowSize: () => ({ width: LIST_STUB.width, height: LIST_STUB.window }),
  }));
  const data = props.data ?? [];
  const Cell = LIST_STUB.cells ? props.CellRendererComponent : undefined;
  // A row on its way out has no height (list-reflow.tsx).
  const tops = Cell ? data.map((_, index) => data.slice(0, index).filter((row) => !isLeaving(row as object)).length * LIST_STUB.row) : [];
  const row = (item: T, index: number) => props.renderItem?.({ item, index, target: 'Cell', extraData: props.extraData });
  return (
    <View>
      {slot(props.ListHeaderComponent)}
      {data.length === 0
        ? slot(props.ListEmptyComponent)
        : data.map((item, index) => (
            <React.Fragment key={props.keyExtractor ? props.keyExtractor(item, index) : index}>
              {Cell ? <Cell index={index} style={{ top: tops[index] }}>{row(item, index)}</Cell> : row(item, index)}
            </React.Fragment>
          ))}
      {slot(props.ListFooterComponent)}
    </View>
  );
}

export const FlashList = React.forwardRef(FlashListStub);
export const AnimatedFlashList = FlashList;
