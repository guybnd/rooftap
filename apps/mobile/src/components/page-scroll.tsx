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
  return <ScrollView {...props} ref={useBothRefs(ref)} />;
});

const KeyboardScroller = React.forwardRef<Scroller, KeyboardAwareScrollViewProps>(function KeyboardScroller(props, ref) {
  return <KeyboardAwareScrollView {...props} ref={useBothRefs(ref) as never} />;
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
}

/** A page that is one long list, under its folding header. */
export function PageList<T>({ head, headGap = HEAD_GAP, keyboard = false, contentContainerStyle, ref, ...props }: PageListProps<T>) {
  const { fold, scroller, height } = usePageFold(headGap);
  const room = typeof keyboard === 'number' ? ({ bottomOffset: keyboard } as object) : null;
  return (
    <PageFoldContext.Provider value={fold}>
      {head}
      <ScrollerContext.Provider value={scroller}>
        <FlashList
          ref={ref}
          keyboardShouldPersistTaps="handled"
          {...props}
          {...room}
          renderScrollComponent={(keyboard === false ? PlainScroller : KeyboardScroller) as FlashListProps<T>['renderScrollComponent']}
          contentContainerStyle={{ paddingHorizontal: PAGE_HEAD_MARGIN, ...(contentContainerStyle as object), paddingTop: height + headGap }}
        />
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
