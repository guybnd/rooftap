// A page's scroller with its folding header (HOUP-808): PageList for a page
// that is one FlashList, PageScroll for a page in a ScrollView. Both take the
// page's <PageHead> as `head`, draw it over the scroller, leave room for it
// at the top (with the status bar), and hand it the scroll offset on the UI
// thread. A page passes no top padding of its own.
import * as React from 'react';
import { ScrollView, View, type ScrollViewProps, type StyleProp, type ViewStyle } from 'react-native';
import { useAnimatedRef, useScrollOffset } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardAwareScrollView, type KeyboardAwareScrollViewProps } from 'react-native-keyboard-controller';
import { FlashList, type FlashListProps, type FlashListRef } from '@shopify/flash-list';
import { useFoldedBarClearance } from '@/components/folded-bar';
import { ReflowCell, ReflowProvider, type ListReflow } from '@/components/list-reflow';
import { PAGE_HEAD_MARGIN, PageFoldContext, cn, useSectionId, type PageFold } from '@homeup/ui';

/** The room between the head and the page's first block. */
const HEAD_GAP = 16;
/** A head with a name row and a lede is about this tall under the status bar: the room before the first measure. */
const HEAD_GUESS = PAGE_HEAD_MARGIN + 36 + 16 + 62 + 24;

/** Heads measured before, by section: a page opened again leaves the right room from its first frame. */
const knownHeights = new Map<string, number>();

type Scroller = ScrollView;

function usePageFold(gap: number) {
  const insets = useSafeAreaInsets();
  const section = useSectionId() ?? '';
  const scroller = useAnimatedRef<Scroller>();
  const scrollY = useScrollOffset(scroller);
  const [height, setHeight] = React.useState(() => knownHeights.get(section) ?? insets.top + HEAD_GUESS);
  const fold = React.useMemo<PageFold>(
    () => ({
      scrollY,
      onHeight: (h) => {
        knownHeights.set(section, h);
        setHeight(h);
      },
      toTop: () => scroller.current?.scrollTo({ y: 0, animated: true }),
      gap,
    }),
    [scrollY, scroller, section, gap],
  );
  return { fold, scroller, height };
}

/** Gives one scroller to the page's own ref and to the fold. */
const ScrollerContext = React.createContext<((node: Scroller | null) => void) | null>(null);

function useBothRefs(ref: React.ForwardedRef<Scroller>) {
  const fold = React.useContext(ScrollerContext);
  return React.useCallback(
    (node: Scroller | null) => {
      if (node) fold?.(node);
      if (typeof ref === 'function') ref(node);
      else if (ref) ref.current = node;
    },
    [fold, ref],
  );
}

const PlainScroller = React.forwardRef<Scroller, ScrollViewProps>(function PlainScroller(props, ref) {
  return <ScrollView keyboardShouldPersistTaps="handled" {...props} ref={useBothRefs(ref)} />;
});

const KeyboardScroller = React.forwardRef<Scroller, KeyboardAwareScrollViewProps>(function KeyboardScroller(props, ref) {
  return <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" {...props} ref={useBothRefs(ref) as never} />;
});

interface HeadedProps {
  /** The page's header, a <PageHead>. */
  head: React.ReactNode;
  /** The room between the head and the page's first block (16). */
  headGap?: number;
  /** The page has fields low on it: the scroller keeps them clear of the keyboard, by this much more than usual. */
  keyboard?: boolean | number;
}

export interface PageListProps<T> extends Omit<FlashListProps<T>, 'renderScrollComponent'>, HeadedProps {
  ref?: React.Ref<FlashListRef<T>>;
  /** The list closes and opens gaps instead of jumping (`useListReflow`, whose `rows` are the `data`). */
  reflow?: ListReflow<T>;
}

/**
 * FlashList keeps the first row it shows where it is when rows come in above it. On a page at its top that hides the
 * very rows that came (a new folder, a first pinned file) and folds the header. So while the first row is still in
 * view under the folded bar, new rows push the page down instead. It stands before the list, so its effect runs
 * before the list's own.
 */
function StayAtTop({ list, data }: { list: React.RefObject<FlashListRef<never> | null>; data: unknown }) {
  const bar = useFoldedBarClearance();
  React.useLayoutEffect(() => {
    const at = list.current;
    if (at && at.getAbsoluteLastScrollOffset() <= at.getFirstItemOffset() - bar) at.prepareForLayoutAnimationRender();
  }, [list, data, bar]);
  return null;
}

/** What a phone answers at once when it is asked where it is. */
type Placed = { measureInWindow?: (then: (x: number, y: number, width: number, height: number) => void) => void };

/**
 * Where a list's first row is now, from the top of the list. `head` is the view the list draws over its rows
 * (ListHeaderComponent). The phone says where that ends. The list's own memory can be behind: FlashList takes no
 * scroll events for a moment after its data changes, so when the page's head grows by a line then, it goes on
 * counting with a scroll that is over, and every row is that line off.
 */
export function rowsTop<T>(list: FlashListRef<T>, head: Placed | null): number {
  let top = list.getFirstItemOffset() - list.getAbsoluteLastScrollOffset();
  (list.getNativeScrollRef() as Placed | null)?.measureInWindow?.((_lx, listY, listWidth) => {
    head?.measureInWindow?.((_x, y, width, height) => {
      // A page that is not on the screen has no size.
      if (listWidth > 0 && width > 0) top = y + height - listY;
    });
  });
  return top;
}

/** The capture button's lip over the foot of a page. */
const FOOT = 32;

/** Scrolls a page's list just far enough to show one row, clear of the folded bar (useFoldedBarClearance) and the foot. */
export function bringRowIntoView<T>(list: FlashListRef<T>, index: number, bar: number) {
  const row = list.getLayout(index);
  if (!row) return;
  const top = list.getFirstItemOffset() + row.y;
  const at = list.getAbsoluteLastScrollOffset();
  const lowest = top - bar;
  const highest = top + row.height + FOOT - list.getWindowSize().height;
  if (at > lowest) list.scrollToOffset({ offset: Math.max(0, lowest), animated: true });
  else if (at < highest) list.scrollToOffset({ offset: highest, animated: true });
}

/** A page that is one long list, under its folding header. */
export function PageList<T>({ head, headGap = HEAD_GAP, keyboard = false, contentContainerStyle, ref, reflow, ...props }: PageListProps<T>) {
  const { fold, scroller, height } = usePageFold(headGap);
  const list = React.useRef<FlashListRef<T>>(null);
  const both = React.useCallback(
    (node: FlashListRef<T> | null) => {
      // Kept while React swaps the handle: StayAtTop reads it in the middle of that.
      if (node) list.current = node;
      if (typeof ref === 'function') ref(node);
      else if (ref) ref.current = node;
    },
    [ref],
  );
  const room = typeof keyboard === 'number' ? ({ bottomOffset: keyboard } as object) : null;
  const foot = reflow?.foot ? { paddingBottom: Number((contentContainerStyle as ViewStyle | undefined)?.paddingBottom ?? 0) + reflow.foot } : null;
  return (
    <PageFoldContext.Provider value={fold}>
      {head}
      <ScrollerContext.Provider value={scroller}>
        <StayAtTop list={list as React.RefObject<FlashListRef<never> | null>} data={props.data} />
        <ReflowProvider value={reflow?.cells ?? null}>
          <FlashList
            ref={both}
            keyboardShouldPersistTaps="handled"
            CellRendererComponent={reflow ? ReflowCell : undefined}
            {...props}
            {...room}
            renderScrollComponent={(keyboard === false ? PlainScroller : KeyboardScroller) as FlashListProps<T>['renderScrollComponent']}
            contentContainerStyle={{ paddingHorizontal: PAGE_HEAD_MARGIN, ...(contentContainerStyle as object), paddingTop: height + headGap, ...foot }}
          />
        </ReflowProvider>
      </ScrollerContext.Provider>
    </PageFoldContext.Provider>
  );
}

export interface PageScrollProps extends Omit<ScrollViewProps, 'contentContainerStyle'>, HeadedProps {
  ref?: React.Ref<ScrollView>;
  contentContainerStyle?: StyleProp<ViewStyle>;
}

/** A page in a plain scroller, under its folding header. */
export function PageScroll({ head, headGap = HEAD_GAP, keyboard = false, contentContainerStyle, ref, ...props }: PageScrollProps) {
  const { fold, scroller, height } = usePageFold(headGap);
  const Body = keyboard === false ? PlainScroller : KeyboardScroller;
  return (
    <PageFoldContext.Provider value={fold}>
      {head}
      <ScrollerContext.Provider value={scroller}>
        <Body
          ref={ref}
          keyboardShouldPersistTaps="handled"
          {...props}
          {...(typeof keyboard === 'number' ? { bottomOffset: keyboard } : null)}
          contentContainerStyle={[{ paddingHorizontal: PAGE_HEAD_MARGIN }, contentContainerStyle, { paddingTop: height + headGap }]}
        />
      </ScrollerContext.Provider>
    </PageFoldContext.Provider>
  );
}

/** What a list page shows between its head and its first row. With nothing to show it takes no room. */
export function PageListTop({ className, children }: { className?: string; children: React.ReactNode }) {
  const shown = React.Children.toArray(children);
  if (shown.length === 0) return null;
  return <View className={cn('gap-4 pb-4', className)}>{shown}</View>;
}
