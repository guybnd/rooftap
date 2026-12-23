// FlashList for tests about reused cells. It gives out cells with FlashList's
// own RenderStackManager, so a cell goes to another row exactly when it does on
// a phone, state and all (flash-list-stub.tsx mounts every row afresh). Use it
// with `vi.mock('@shopify/flash-list', () => import('./recycling-list'))`.
import * as React from 'react';
import { act } from '@testing-library/react';
import { View } from 'react-native';
import { RenderStackManager } from '../../../../node_modules/@shopify/flash-list/dist/recyclerview/RenderStackManager.js';
import { ConsecutiveNumbers } from '../../../../node_modules/@shopify/flash-list/dist/recyclerview/helpers/ConsecutiveNumbers.js';

const ON_SCREEN = 16;

let scroll: (from: number) => void = () => {};
/** Scrolls the list last drawn so that row `from` is its first on screen. */
export const scrollList = (from: number) => act(async () => scroll(from));

const slot = (S: any) => (!S ? null : React.isValidElement(S) ? S : <S />);

export const FlashList = React.forwardRef(function RecyclingList(p: any, ref: any) {
  const [manager] = React.useState(() => new (RenderStackManager as any)());
  const [from, setFrom] = React.useState(0);
  React.useImperativeHandle(ref, () => ({
    scrollToIndex() {},
    scrollToOffset() {},
    scrollToEnd() {},
    prepareForLayoutAnimationRender() {},
    // Nothing is measured here: a list at its first row is at its top.
    getFirstItemOffset: () => 0,
    getAbsoluteLastScrollOffset: () => from,
  }));
  scroll = setFrom;
  const data = p.data ?? [];
  const last = Math.min(data.length, from + ON_SCREEN) - 1;
  manager.sync(
    (i: number) => p.keyExtractor(data[i], i),
    (i: number) => p.getItemType?.(data[i], i) ?? 'default',
    last < from ? (ConsecutiveNumbers as any).EMPTY : new (ConsecutiveNumbers as any)(from, last),
    data.length
  );
  const cells = Array.from(manager.getRenderStack().entries()) as [string, { index: number }][];
  return (
    <View>
      {slot(p.ListHeaderComponent)}
      {cells.map(([key, { index }]) => (
        <View key={key} testID={`cell-${index}`}>
          {p.renderItem({ item: data[index], index, target: 'Cell' })}
        </View>
      ))}
      {slot(p.ListFooterComponent)}
    </View>
  );
});
