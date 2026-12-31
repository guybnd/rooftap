// HOUP-68: native port of apps/web/src/components/ui/list-item.tsx.
//
// Two web mechanisms have no 1:1 RN equivalent (flagged in the approved
// plan review) and are re-expressed rather than blindly ported:
//  - `divide-y divide-border` (ListGroup): RN has no sibling-selector
//    dividers — ListGroup now inserts an explicit 1px divider View between
//    children instead.
//  - the `grid-rows-[0fr]->[1fr]` collapse animation (ListItemBody): RN has
//    no CSS grid/auto-height transitions — ListItemBody uses Reanimated's
//    enter/exit transitions on a plain conditional render instead of
//    interpolating a measured height.
//
// The web `asChild`/Slot polymorphism (render as Link vs. div) is dropped —
// RN's Pressable already behaves like a plain View with no handlers attached,
// so ListItem is always a Pressable; consumers pass `onPress` (or omit it).
import * as React from 'react';
import { Pressable, Text, View, type PressableProps, type TextProps, type ViewProps } from 'react-native';
import Animated, { FadeIn, FadeOut, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { EnterView } from './enter-view';
import { cva } from 'class-variance-authority';
import { cn } from '../lib/cn';
import { cacheByLook } from '../lib/key-cache';
import { kitFaceStyle } from '../lib/kit-face';
import { EdgeLight } from './edge-light';
import { flattenMetaChildren } from '../lib/flatten-meta-children';
import { shouldWrapTitleChildren } from '../lib/list-item-title';
import { LIST_ROWS, LIST_TITLE_LINES, POP_LIFT, POP_PRESS, capRows, keptChild, listShowMoreLabel, useFocusReveal, useLatched } from '@homeup/core';
import { HoldFillOverlay } from '../primitives/hold-fill-overlay';
import { PopPressContext, PopSinkBox, usePopPress, usePopPressScope } from '../primitives/pop-press';
import { notePopGrowSource } from '../primitives/pop-grow-source';
import { useThemeMaterial } from '../theme/theme-provider';
import { useSketchBox } from '../theme/sketch';
// Ui Text paints ink on a Pop bright block (pop-ink.tsx); RN Text does not.
import { Text as UiText } from './text';
import { PopOnBlockContext, usePopBlockInk } from '../theme/pop-ink';
import { Pill } from './pill';
import { ArriveView } from './arrive';
import { RowHost } from './row-host';
import { ScratchOffDoneContext } from './scratch-off';
import { ShowMoreRow } from './show-more-row';
import { Lock } from '../icons';

// H4: the outer `ListGroup` owns the single border level per view; rows
// inside it are never individually bordered cards.
// M2: 55px row floor (settings rows measure ~54dp on device).
// `items-start` (not `-center`) so the leading slot aligns to the title's
// cap-height instead of centering against the full title+meta stack.
const listItemVariants = cva('relative w-full min-h-[55px] flex-row items-start gap-3 p-3');

export interface ListItemProps extends Omit<PressableProps, 'children'> {
  /** Whether the optional `ListItemBody` beneath this row is open. */
  expanded?: boolean;
  /** FLUX-198 parity: opt-in hold-to-edit fill (0->1). Renders `<HoldFillOverlay>` behind the row's content. Omit for no behavior/visual change. */
  holdProgress?: number;
  children?: React.ReactNode;
}

/**
 * The row's press class: a touch-down tint, or nothing inside a sticker that
 * sinks (the sticker shows the press). No `active:` variant means NativeWind
 * keeps no press state for the row.
 */
export function listItemPressClass(inSinkingSticker: boolean): string {
  return inSinkingSticker ? '' : 'active:bg-accent/30';
}

function ListItem({ expanded = false, holdProgress, className, children, onPressIn, onPressOut, onTouchCancel, onPress, ...props }: ListItemProps) {
  const material = useThemeMaterial();
  // Pop (Hearth 8.2): a row inside a sticker that sinks (a Home row sticker,
  // the Tonight card) presses the whole sticker instead of tinting itself.
  // A row with nothing to press leaves its sticker alone.
  const scope = usePopPressScope();
  const press = scope && !props.disabled && (onPress || props.onLongPress) ? scope : null;
  return (
    <Pressable
      // `active:` (NativeWind's press-state variant, same mechanism Button
      // uses for `active:bg-primary/80`) gives touch-down the same
      // `bg-accent/30` feedback `expanded` already uses statically - a plain
      // className with no press variant gave native rows zero touch-down
      // feedback (reads as lag). PressableProps.className is typed as a
      // plain string (inherited from ViewProps), not the `{pressed}` render
      // prop `style` supports, so the variant has to live in the class list.
      // A row inside a sticker that sinks shows its press through the
      // sticker, so it has no `active:` class: NativeWind then tracks no
      // press state for it, and a press no longer redraws the whole row
      // twice for a tint nobody sees (Guy's pick B, Dec 21). A row that
      // does nothing on a press keeps the tint, as before.
      className={cn(listItemVariants(), listItemPressClass(!!press), expanded && 'bg-accent/30', className)}
      // Pop, Guy's rule: a row is pressed once the finger has rested on it,
      // never by a scroll or a swipe that starts on it (Android's own lists
      // wait the same 100 ms). A quick tap still shows as the finger leaves.
      unstable_pressDelay={material.pop ? POP_PRESS.restMs : undefined}
      onPressIn={
        press
          ? (e) => {
              press.pressIn();
              onPressIn?.(e);
            }
          : onPressIn
      }
      onPressOut={
        press
          ? (e) => {
              press.pressOut();
              onPressOut?.(e);
            }
          : onPressOut
      }
      onTouchCancel={
        press
          ? (e) => {
              press.letGo();
              onTouchCancel?.(e);
            }
          : onTouchCancel
      }
      onPress={
        press && onPress
          ? (e) => {
              // Round 2 "open": a sheet this tap opens grows out of the row's sticker.
              notePopGrowSource(press.grow?.() ?? null);
              onPress(e);
            }
          : onPress
      }
      {...props}
    >
      {holdProgress !== undefined && <HoldFillOverlay progress={holdProgress} />}
      {/* The press is this row's alone: a row deeper in (a picker's sheet opened from here) never sinks the sticker. */}
      {scope ? <PopPressContext.Provider value={null}>{children}</PopPressContext.Provider> : children}
    </Pressable>
  );
}

export interface ListGroupProps extends ViewProps {
  /**
   * Default `true`: the single-bordered-card treatment. Pass `false` for an
   * inset region already inside another card (HOUP-332's inline checklist
   * panel) — no border, no shadow, no card-in-card, hairline dividers only.
   */
  bordered?: boolean;
  /**
   * The whole card is one thing to press: a single row that opens something
   * (Home's Tonight card). Pop then draws the card as a sticker that sinks
   * onto its drop while its row is pressed (Hearth 8.2). With it, `className`
   * and `style` only place the card (margins, visibility): they sit on a
   * wrapper around the sticker.
   */
  pressable?: boolean;
  /** The list's section: under the edge light (Graphite) its hue lights the card. */
  sectionId?: string;
  /**
   * A list of details (an item sheet's rows): Pop keeps it white. Without it a list whose rows all wear
   * one section's tile takes that tile's colour, and a sheet's list changed colour as its rows loaded (HOUP-934).
   */
  plain?: boolean;
  /**
   * Rows shown before a "Show N more items" row (HOUP-1030): core LIST_ROWS by
   * default. A number sets the list's own cap; `false` shows every row, for a
   * list that is short by nature (a guard counts these: a long list is a
   * virtual list instead).
   */
  cap?: number | false;
  /** Row keys that show wherever they fall in a cut list: the rows the person just added (useAddedRows). */
  keep?: ReadonlySet<string>;
  /**
   * A last row that belongs to the card and is no part of its list ("Add card"): it stays under the
   * Show more row, so a long list never hides it (HOUP-1038).
   */
  footer?: React.ReactNode;
}

/**
 * H4 list container: single border + shadow for the whole list, with hairline
 * dividers between `ListItem` rows. Wrap every list of `ListItem` rows in
 * this instead of a bare gapped column.
 *
 * HOUP-132: the group's shadow is the theme's `--card-shadow` — the same
 * elevation token `Card` uses, since ListGroup is the "single bordered
 * surface" the design language treats interchangeably with a card (H4).
 */
const NIGHT_SKETCH_DIVIDER = { backgroundColor: 'rgba(255, 255, 255, 0.22)' };
// Pop (Guy, Dec 5: "like today but maybe slightly thicker lines"): 2px ink rules between rows.
const popDivider = cacheByLook((look) => ({ height: 2, backgroundColor: look.rule }));

const GROUP_CARD = 'overflow-hidden rounded-3xl border border-border/60 bg-card';

function ListGroup({ className, style, children, bordered = true, pressable = false, sectionId, plain = false, cap = LIST_ROWS, keep, footer, ...props }: ListGroupProps) {
  const all = React.Children.toArray(children);
  // A long list shows its first rows and a Show more row (core capped-list.ts, HOUP-1030).
  const [showAll, setShowAll] = React.useState(false);
  // A focus link opening at a row behind the cut (useFocusReveal): show all, and keep them shown.
  const revealed = useLatched(useFocusReveal());
  const { shown, hidden } = cap === false ? { shown: all, hidden: 0 } : capRows(all, cap, showAll || revealed, keep?.size ? (child) => keptChild(child, keep) : undefined);
  const items = hidden > 0 ? [...shown, <ShowMoreRow key="show-more" label={listShowMoreLabel(hidden)} onPress={() => setShowAll(true)} />] : [...shown];
  if (footer) items.push(<React.Fragment key="footer">{footer}</React.Fragment>);
  const material = useThemeMaterial();
  // Marker sketch: an ink outline and a block in the rows' section hue; at
  // night the dividers go faint white on the plum card.
  const sketch = useSketchBox({ inherit: !bordered, plain, className: pressable ? undefined : className });
  const nightSketch = material.sketch && material.statusBarStyle === 'light';
  const rows = (
    <sketch.Group>
      {sectionId && bordered ? <EdgeLight sectionId={sectionId} /> : null}
      {/* A group is its rows' place (HOUP-774): square, so a bordered group's own corners cut the fill, and the
          rows of an unframed one (a checklist inside an open task) stay in it, never reaching a card further out. */}
      <RowHost>
        {items.map((child, index) => (
          <React.Fragment key={React.isValidElement(child) && child.key != null ? child.key : index}>
            {index > 0 && <View className="h-px bg-border" style={material.pop ? popDivider(material.look) : nightSketch ? NIGHT_SKETCH_DIVIDER : undefined} />}
            {child}
          </React.Fragment>
        ))}
      </RowHost>
    </sketch.Group>
  );
  if (material.pop && bordered && pressable) {
    return (
      <SinkingGroup className={className} style={style} cardStyle={[{ boxShadow: material.cardShadow }, kitFaceStyle(material.kit.face), sketch.style]} {...props}>
        {rows}
      </SinkingGroup>
    );
  }
  return (
    <ArriveView className={cn(bordered && GROUP_CARD, className)} style={bordered ? [{ boxShadow: material.cardShadow }, kitFaceStyle(material.kit.face), sketch.style, style] : style} {...props}>
      {rows}
    </ArriveView>
  );
}

/** Pop: a list card that is one thing to press. The row inside presses it, and the whole sticker sinks. */
function SinkingGroup({ cardStyle, children, ...props }: ViewProps & { cardStyle: ViewProps['style'] }) {
  const press = usePopPress();
  return (
    <ArriveView {...props}>
      <PopSinkBox className={GROUP_CARD} style={cardStyle} press={press}>
        <PopPressContext.Provider value={press}>{children}</PopPressContext.Provider>
      </PopSinkBox>
    </ArriveView>
  );
}

function ListItemLeading({ className, ...props }: ViewProps) {
  // `mt-0.5` compensates for the row's `items-start` (was `items-center`):
  // it nudges the leading chip/checkbox down to the title's cap-height
  // instead of leaving it pinned to the row's very top edge.
  return <View className={cn('relative mt-0.5 shrink-0 flex-row items-center justify-center', className)} {...props} />;
}

function ListItemContent({ className, ...props }: ViewProps) {
  return <View className={cn('relative min-w-0 flex-1 flex-col gap-0.5', className)} {...props} />;
}

/**
 * Pop: a row that is being stamped Done has a pen line drawn through its
 * words. Whoever stamps it (the lifted row) gives how far the line has run, 0 to 1.
 */
export const PopPenLineContext = React.createContext<SharedValue<number> | null>(null);

function PenLine({ run }: { run: SharedValue<number> }) {
  const { look } = useThemeMaterial();
  const line = useAnimatedStyle(() => ({ width: `${Math.max(0, Math.min(1, run.value)) * 100}%` }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: 'absolute', left: 0, top: `${POP_LIFT.pen.at * 100}%`, height: POP_LIFT.pen.px, backgroundColor: look.ink }, line]}
    />
  );
}

/**
 * The "Just me" lock after a private row's title. In Pop the row's face shows
 * the owner's avatar (AssigneePicker, rowmarks A), so the lock by the title is
 * the only sign the row is private. Its own component, so a shared row pays
 * for its hooks only when it is private.
 */
function JustMeLock() {
  const pop = useThemeMaterial().pop;
  // On a filled row (Tasks' due fill at night) the lock takes the block's ink, like the title.
  const blockInk = React.useContext(PopOnBlockContext)?.ink.color;
  if (!pop) return null;
  return blockInk ? (
    <Lock size={13} strokeWidth={2.5} className="ml-1" color={blockInk} accessibilityLabel="Just me" />
  ) : (
    <Lock size={13} strokeWidth={2.5} className="ml-1 text-foreground" accessibilityLabel="Just me" />
  );
}

type ListItemTitleProps = TextProps & {
  children?: React.ReactNode;
  /** The row is "Just me" (private): a lock follows the title. Every row that can be private passes it (just-me-lock.test.ts). */
  justMe?: boolean;
};

function ListItemTitle({ className, children, style, justMe = false, ...props }: ListItemTitleProps) {
  const pen = React.useContext(PopPenLineContext);
  // A ticked title, or one with the Pop pen line, keeps to one line: each draws one line through it.
  const lines = React.useContext(ScratchOffDoneContext) ? 1 : LIST_TITLE_LINES;
  // Vapor: on a bright block the title is ink, as the shared Text letters it
  // (the RN Text keeps its own face; HOUP-724 follow-up: Tonight on pink).
  const blockInk = usePopBlockInk(className);
  const titleStyle = blockInk ? [blockInk, style] : style;
  // The children stay inline in each branch: the raw text scan reads a local built from them as a View.
  // Plain words stand alone: a box around them is one view more on every row of every list (HOUP-1150).
  if (!pen && !justMe && shouldWrapTitleChildren(children)) {
    return (
      <Text numberOfLines={lines} className={cn('min-w-0 shrink font-medium text-foreground', className)} style={titleStyle} {...props}>
        {children}
      </Text>
    );
  }
  return (
    <View className="min-w-0 flex-row items-center gap-1.5">
      {!shouldWrapTitleChildren(children) ? (
        children
      ) : pen ? (
        // The line is as long as the words, so they sit in a box of their own.
        <View style={{ flexShrink: 1, minWidth: 0 }}>
          <Text numberOfLines={1} className={cn('font-medium text-foreground', className)} style={titleStyle} {...props}>
            {children}
          </Text>
          <PenLine run={pen} />
        </View>
      ) : (
        // shrink: a long title wraps beside the Just me lock instead of pushing it off the row.
        <Text numberOfLines={lines} className={cn('shrink font-medium text-foreground', className)} style={titleStyle} {...props}>
          {children}
        </Text>
      )}
      {justMe ? <JustMeLock /> : null}
    </View>
  );
}

/**
 * A row title's words when the row builds its own title (an inline editor, a
 * done line): the same lines and letters as ListItemTitle's own text, so every
 * row's title wraps the same (core LIST_TITLE_LINES).
 */
function ListItemTitleText({ className, style, ...props }: TextProps & { children?: React.ReactNode }) {
  const blockInk = usePopBlockInk(className);
  const lines = React.useContext(ScratchOffDoneContext) ? 1 : LIST_TITLE_LINES;
  // The shared Text (its font cascade and Pop face), as the to-do title had before it moved here:
  // the plain RN Text dropped the face, so To-dos titles lost their weight on the phone (HOUP-924 frames).
  return <UiText numberOfLines={lines} className={cn('font-medium text-foreground', className)} style={blockInk ? [blockInk, style] : style} {...props} />;
}

function isChipChild(node: React.ReactNode): boolean {
  return React.isValidElement(node) && node.type === Pill;
}

function isTextChild(node: React.ReactNode): node is string | number {
  return typeof node === 'string' || typeof node === 'number';
}

function ListItemMeta({ className, children, ...props }: ViewProps) {
  // Bakes a ' · ' separator between meta children instead of relying on a
  // bare flex-wrap gap - two adjacent captions ("1d overdue" "Med") used to
  // read as a single run with a stray gap instead of grammatical meta text
  // ("status · type · data fragments" per Hearth's meta grammar). Skipped
  // next to a `Pill` child - chip rows (e.g. shelf-life's Custom/Hidden
  // pills, recipe cuisine tags) already carry their own visual boundary and
  // a dot between two pills reads as noise, not grammar.
  //
  // HOUP-305: top-level fragments are flattened first — toArray treats a
  // `<>a b c</>` child as ONE item, which put every fragment of HeroTaskRow's
  // meta into a single column-direction wrapper View (fragments stacked
  // vertically, no dots).
  const items = flattenMetaChildren(children);
  // One part has nothing to sit beside: no row and no wrapper, one view less on
  // most rows of every list (HOUP-1150). `items-start` keeps it as wide as its words.
  if (items.length === 1 && !isChipChild(items[0])) {
    return (
      <View className={cn('min-w-0 items-start', className)} {...props}>
        {isTextChild(items[0]) ? <UiText className="text-caption text-muted-foreground">{items[0]}</UiText> : items[0]}
      </View>
    );
  }
  return (
    // HOUP-253: `min-w-0` here too - without it, this nested flex-wrap row's
    // intrinsic content width can still push `ListItemContent` wider than
    // available space even though Content itself has `min-w-0 flex-1`.
    <View className={cn('min-w-0 flex-row flex-wrap items-center gap-1.5', className)} {...props}>
      {items.map((child, index) => {
        const isChip = isChipChild(child);
        const needsDot = index > 0 && !isChip && !isChipChild(items[index - 1]);
        return (
          <React.Fragment key={index}>
            {needsDot && <UiText className="text-caption text-muted-foreground">·</UiText>}
            {/* HOUP-253: non-chip children get a shrinkable min-w-0 wrapper
                so a long unbroken caption wraps within the row instead of
                forcing row width (RN Views/Text default to flexShrink 0).
                Pills are left bare - they're fixed-size by design. */}
            {/* A bare string or number child (`<ListItemMeta>{entry.body}</ListItemMeta>`)
                gets the meta caption Text: React Native throws "Text strings
                must be rendered within a <Text> component" for text inside
                the wrapper View. */}
            {isChip ? (
              child
            ) : (
              <View className="min-w-0 shrink">
                {isTextChild(child) ? <UiText className="text-caption text-muted-foreground">{child}</UiText> : child}
              </View>
            )}
          </React.Fragment>
        );
      })}
    </View>
  );
}

function ListItemTrailing({ className, ...props }: ViewProps) {
  // See ListItemLeading's `mt-0.5` note - same cap-height compensation for
  // the row's `items-start` alignment.
  return <View className={cn('relative mt-0.5 shrink-0 flex-row items-center gap-1', className)} {...props} />;
}

export interface ListItemBodyProps extends ViewProps {
  /** Controls the collapse/expand transition independent of the root's `expanded` (kept in sync by the consumer). */
  expanded?: boolean;
}

function ListItemBody({ expanded = false, className, children, ...props }: ListItemBodyProps) {
  if (!expanded) return null;
  return (
    <EnterView
      entering={FadeIn.duration(200)}
      exiting={FadeOut.duration(150)}
      className={cn('bg-muted/20 px-3 pb-3', className)}
      {...props}
    >
      {children}
    </EnterView>
  );
}

export {
  ListItem,
  ListGroup,
  ListItemLeading,
  ListItemContent,
  ListItemTitle,
  ListItemTitleText,
  ListItemMeta,
  ListItemTrailing,
  ListItemBody,
  listItemVariants,
};
