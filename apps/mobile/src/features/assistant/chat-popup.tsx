// Rooftap Assistant: the pop-up chat. It grows out of the + (swipe up or
// hold the +, the capture sheet's "Chat with Rooftap", a tapped notification
// or "Rooftap answered" banner) over whatever screen is open, and minimising
// shrinks it back into the +. Minimised, the conversation stays: a reply that
// lands meanwhile shows the "Rooftap answered" banner and lights the + dot,
// and reopening shows it. core's openAssistantPopup() reaches this one host, mounted at the app
// root. Web twin: apps/web/src/components/assistant-chat-popup.tsx.
import * as React from 'react';
import { AppState, Keyboard, Modal, Pressable, ScrollView, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaFrame, useSafeAreaInsets } from 'react-native-safe-area-context';
import { currentPath, useRouteChange, useRouteSelect } from '@/lib/route-now';
import { ChevronDown, Maximize2, MessagesSquare, SquarePen, Trash2, X } from '@homeup/ui/src/icons';
import {
  MOTION_DURATIONS_MS,
  chatChoices,
  bubbleMenuBelow,
  bubbleMenuChoices,
  bubbleSpot,
  setBubbleSpot,
  snapBubble,
  stepChoice,
  useAssistantPopupState,
  usePopupChats,
  usePopupSlot,
  usePopupSlotValue,
  usePopupThread,
  openChatChoice,
  chatChipLabel,
  type PopupThreadProps,
  type BackToChatProps,
  useModules,
  type AssistantEdgePace,
  type ChatChoice,
  type PopupSlot,
} from '@homeup/core';
import { useKeyboardHandler } from 'react-native-keyboard-controller';
import { Button, LeadingTile, ListGroup, SheetMenuDivider, SheetMenuItem, SpectrumEdge, Text, cn, haptics, toast, useKeyboardOffset, useThemeMaterial, useStillMotion, useLatestCallback } from '@homeup/ui';
import { useDataCache } from '@/lib/data-cache';
import { sectionIconFor } from '@/lib/section-icons';
import { useOpenRoute } from '@/lib/tab-routes';
import { assistantApi } from './assistant-api';
import { ConversationRow } from './conversation-row';
import { ThreadFooter, ThreadMessages } from './thread-body';
import { devicePosition } from '@/lib/device/position';
import { HelperMark, RooftapTile } from '@/components/brand/rooftap-mark';
import { SpectrumOutline } from '@/components/brand/spectrum-outline';
import { perfMark, perfWatchJs } from '@/lib/perf-log';

const SWIFT_OUT = Easing.bezier(0.16, 1, 0.3, 1);
const EASE_IN = Easing.bezier(0.42, 0, 1, 1);
/** The + sits this far above the bottom inset (tab bar row 58 less its -top-5 lift, to its centre). */
const FAB_CENTER_FROM_BOTTOM = 54;
/** The card rests this far above the bottom inset, covering the tab bar. */
const CARD_GAP = 10;
/** A drag down the header past this (or a flick) minimises. */
const DISMISS_PX = 110;
const DISMISS_VELOCITY = 800;

const popupToast = { error: (m: string) => toast.error(m), message: (m: string) => toast.message(m) };

/** What the thread hands its card (core PopupSlot): the card stays put while the chat inside changes. */
interface PopupContent {
  /** Changes with the chat, so the inside starts clean. */
  key: number;
  pace: AssistantEdgePace;
  onSwipe?: (step: 1 | -1) => void;
  header: React.ReactNode;
  body: React.ReactNode;
}

export function AssistantChatPopup() {
  const modules = useModules();
  const { group } = useDataCache();
  const on = modules.isEnabled('assistant') && !!group?.id;
  const { state, minimize, dismissBack, fresh, remember } = useAssistantPopupState(on);
  const slot = usePopupSlot<PopupContent>();
  // How far the chat (or the chats list) is scrolled: a drag down anywhere closes the card only from the top.
  // The card's, not each chat's, so the card's gestures never change between hops.
  const scrollY = useSharedValue(0);
  // A chat reached by a hop (the card was already open) leaves the keyboard
  // down, so the next chip tap hops instead of only closing the keyboard.
  const wasOpen = React.useRef(false);
  const landed = React.useRef({ key: state.key, hop: false });
  if (landed.current.key !== state.key) landed.current = { key: state.key, hop: wasOpen.current };
  React.useEffect(() => {
    wasOpen.current = state.open;
  });

  if (!on) return null;
  // The thread is keyed (a new chat starts clean) but the card is not, so
  // hopping between chats swaps what is inside it, with no shrink and grow.
  // The card's header and body are not keyed either: a hop updates the views
  // already on screen instead of building them again, which is most of what a
  // hop cost on a phone. Parts that hold one chat's state (the text box, the
  // brief, the scroll) reset themselves on chatKey.
  return (
    <>
    <PopupThread
      key={state.key}
      slotKey={state.key}
      slot={slot}
      scrollY={scrollY}
      open={state.open}
      hopped={landed.current.hop}
      target={state.target}
      ask={state.ask}
      back={state.back}
      onMinimize={minimize}
      onNavigateAway={() => minimize('navigate')}
      onDismissBack={dismissBack}
      onFresh={fresh}
      onConversation={remember}
    />
    <PopupSurface slot={slot} scrollY={scrollY} open={state.open} onMinimize={minimize} />
    </>
  );
}

function PopupThread({
  slotKey,
  slot,
  scrollY,
  hopped,
  ...props
}: PopupThreadProps & {
  slotKey: number;
  slot: PopupSlot<PopupContent>;
  scrollY: SharedValue<number>;
  /** Reached by a hop from another chat, with the card already open. */
  hopped: boolean;
}) {
  const { open, target, onFresh, onMinimize, onNavigateAway } = props;
  const { isOnline } = useDataCache();
  React.useEffect(() => perfMark('helper:thread-mounted', `${slotKey} ${target.helper ?? 'rooftap'}`), []); // eslint-disable-line react-hooks/exhaustive-deps
  const openRoute = useOpenRoute();
  // The screen behind the chat, so "this" in a question can mean what is open. Read only while the
  // chat is open: a closed chat does not render again on every page change (lib/route-now.ts).
  // Closed, it keeps the page it closed on, so the "looking at" chip stays while the card shrinks.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- read again each time the chat opens or closes
  const closedOn = React.useMemo(() => currentPath(), [open]);
  const pathname = useRouteSelect((p) => (open ? p : closedOn)) ?? undefined;
  const openRef = React.useRef(open);
  React.useEffect(() => {
    openRef.current = open;
  }, [open]);
  // A tap in the chat (a row, a link) opened another screen behind it: the
  // item shows as usual, and a "Back to chat" pill brings the chat back.
  useRouteChange(() => {
    if (openRef.current) onNavigateAway();
  });

  const { thread, conversation, helper, title, status, pace, choices, canHop, chats, remove, expand, typeFirst, setListening, backProps } = usePopupThread(
    props,
    {
      api: assistantApi,
      inFront: () => AppState.currentState === 'active',
      toast: popupToast,
      screen: currentPath,
      here: devicePosition,
      go: openRoute,
    },
    { active: open }
  );
  const showChats = chats.shown;
  const onScrollY = React.useCallback((y: number) => {
    scrollY.value = y;
  }, [scrollY]);
  React.useEffect(() => {
    scrollY.value = 0;
  }, [showChats, scrollY]);
  // A sideways swipe on the header hops too.
  const hop = (step: 1 | -1) => {
    const next = stepChoice(choices, helper, step);
    if (!next) return;
    haptics.select();
    openChatChoice(next);
  };

  const header = (
        <View>
        <View className="flex-row items-center gap-1 pb-2 pl-3.5 pr-1.5">
          {!showChats && (
            // A helper wears its own mark: the Rooftap roof over its module's icon.
            helper ? (
              <HelperMark helper={helper} Icon={sectionIconFor(helper)} working={thread.thinking} />
            ) : (
              <RooftapTile size="md" working={thread.thinking} />
            )
          )}
          <View className={showChats ? 'min-w-0 flex-1 pl-0.5' : 'min-w-0 flex-1 pl-2'}>
            <Text numberOfLines={1} className="text-body font-semibold text-foreground">
              {title}
            </Text>
            {status && (
              <Text numberOfLines={1} className="text-xs text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
                {status}
              </Text>
            )}
          </View>
          <Pressable
            onPress={chats.toggle}
            accessibilityRole="button"
            accessibilityLabel={showChats ? 'Back to this chat' : 'Your chats'}
            accessibilityState={{ selected: showChats }}
            className={`h-11 w-10 items-center justify-center rounded-lg ${showChats ? 'bg-muted' : ''}`}
          >
            <MessagesSquare size={18} className={showChats ? 'text-foreground' : 'text-muted-foreground'} />
          </Pressable>
          <Pressable onPress={onFresh} accessibilityRole="button" accessibilityLabel="New quick ask" className="h-11 w-10 items-center justify-center rounded-lg">
            <SquarePen size={18} className="text-muted-foreground" />
          </Pressable>
          {remove && (
            <Pressable
              onPress={remove}
              accessibilityRole="button"
              accessibilityLabel="Delete this conversation"
              className="h-11 w-10 items-center justify-center rounded-lg"
            >
              <Trash2 size={18} className="text-muted-foreground" />
            </Pressable>
          )}
          {expand && (
            <Pressable onPress={expand} accessibilityRole="button" accessibilityLabel="Open full screen" className="h-11 w-10 items-center justify-center rounded-lg">
              <Maximize2 size={18} className="text-muted-foreground" />
            </Pressable>
          )}
          <Pressable onPress={onMinimize} accessibilityRole="button" accessibilityLabel="Minimise" className="h-11 w-10 items-center justify-center rounded-lg">
            <ChevronDown size={20} className="text-muted-foreground" />
          </Pressable>
        </View>
        {canHop ? <HelperStrip choices={choices} current={helper} /> : null}
        </View>
  );

  const body = showChats ? (
        <PopupChats currentId={conversation?.id ?? null} onPick={chats.pick} onAll={chats.all} onScrollY={onScrollY} />
      ) : (
        <>
          <ThreadMessages thread={thread} chatKey={slotKey} offline={!isOnline} onScrollY={onScrollY} />
          <ThreadFooter thread={thread} chatKey={slotKey} offline={!isOnline} autoFocus={open && !hopped && typeFirst} onFresh={onFresh} band lookingAt={pathname} onListening={setListening} />
        </>
      );

  // Every render hands the card what it shows now (before paint, so a hop never flashes the old chat).
  const onSwipe = canHop ? hop : undefined;
  React.useLayoutEffect(() => {
    slot.set({ key: slotKey, pace, onSwipe, header, body });
  });

  return backProps && <BackToChat {...backProps} />;
}

/**
 * The chats the pop-up can hop between: plain Rooftap, then each helper that
 * is on (core chatChoices). The one on show is filled; a tap, or a sideways
 * swipe on the header, opens another where it was left.
 */
// Where the strip was scrolled, so a strip drawn again (the card reopened)
// starts where the last one was, not back at the start.
let stripX = 0;
/** The strip's inset from the card's sides, clear of the widest spectrum edge (3.5px plus its wobble). */
const STRIP_INSET = 5;

function HelperStrip({ choices, current }: { choices: ChatChoice[]; current: string | null }) {
  // The chip tapped lights at once; the chat behind it swaps on the next frame, so the tap never waits on it.
  const [picked, setPicked] = React.useState<string | null | undefined>(undefined);
  // The strip stays on screen across hops: a new chat clears the pick.
  const [seen, setSeen] = React.useState(current);
  if (seen !== current) {
    setSeen(current);
    setPicked(undefined);
  }
  const lit = picked === undefined ? current : picked;
  const ref = React.useRef<ScrollView>(null);
  const width = React.useRef(0);
  const chips = React.useRef(new Map<string, { x: number; w: number }>());
  const shown = React.useRef(false);
  const currentKey = current ?? 'rooftap';
  // Once the strip and the chip on show are measured, bring that chip into view if it is not.
  const reveal = () => {
    const chip = chips.current.get(currentKey);
    if (shown.current || !chip || !width.current) return;
    shown.current = true;
    const pad = 12;
    if (chip.x - pad < stripX) ref.current?.scrollTo({ x: Math.max(0, chip.x - pad), animated: true });
    else if (chip.x + chip.w + pad > stripX + width.current) ref.current?.scrollTo({ x: chip.x + chip.w + pad - width.current, animated: true });
  };
  React.useEffect(() => {
    shown.current = false;
    reveal();
  }, [currentKey]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={{ marginHorizontal: STRIP_INSET }} className="overflow-hidden">
    <ScrollView
      keyboardShouldPersistTaps="handled"
      ref={ref}
      horizontal
      showsHorizontalScrollIndicator={false}
      contentOffset={{ x: stripX, y: 0 }}
      onScroll={(e) => {
        stripX = e.nativeEvent.contentOffset.x;
      }}
      scrollEventThrottle={32}
      onLayout={(e) => {
        width.current = e.nativeEvent.layout.width;
        if (!shown.current) ref.current?.scrollTo({ x: stripX, animated: false });
        reveal();
      }}
      contentContainerStyle={{ paddingHorizontal: 14 - STRIP_INSET }}
      contentContainerClassName="gap-1.5 pb-2"
      accessibilityRole="tablist"
    >
      {choices.map((c) => {
        const on = c.helper === lit;
        const key = c.helper ?? 'rooftap';
        return (
          <Pressable
            key={key}
            onLayout={(e) => {
              chips.current.set(key, { x: e.nativeEvent.layout.x, w: e.nativeEvent.layout.width });
              if (key === currentKey) reveal();
            }}
            onPress={() => {
              if (on) return;
              haptics.select();
              perfMark('helper:tap', key);
              perfWatchJs('helper-swap', 3000);
              setPicked(c.helper);
              requestAnimationFrame(() => setTimeout(() => openChatChoice(c), 0));
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            className={cn('h-8 flex-row items-center gap-1.5 rounded-full px-3', on ? 'bg-card' : 'bg-muted active:bg-muted/70')}
          >
            {on ? <SpectrumOutline /> : null}
            {c.helper ? (
              <View style={{ transform: [{ scale: 0.6 }] }} className="-mx-1.5">
                <LeadingTile sectionId={c.helper} Icon={sectionIconFor(c.helper)} size="sm" />
              </View>
            ) : (
              <View style={{ transform: [{ scale: 0.6 }] }} className="-mx-1.5">
                <RooftapTile size="sm" />
              </View>
            )}
            <Text className={cn('text-xs text-foreground', on ? 'font-semibold' : 'font-medium')}>
              {chatChipLabel(c)}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
    </View>
  );
}

/**
 * The chat, put away, offering itself back: a "Back to <chat>" pill after a
 * tap in the chat opened an item, or a bubble at the edge for a helper chat
 * swiped away. Either one opens the chat where it was; the x lets it go (the
 * chat stays behind the +).
 */
function BackToChat({ mode, label, helper, working, waiting, choices, onOpen, onDismiss }: BackToChatProps) {
  const insets = useSafeAreaInsets();
  const frame = useSafeAreaFrame();
  const material = useThemeMaterial();
  const [menu, setMenu] = React.useState(false);
  const mark = (small: boolean) => (
    <View>
      {helper ? (
        <HelperMark helper={helper} Icon={sectionIconFor(helper)} size={small ? 28 : 36} working={working} />
      ) : (
        <RooftapTile size={small ? 'sm' : 'md'} working={working} />
      )}
      {waiting && !working ? <View className="absolute -right-1 -top-1 h-3 w-3 rounded-full border-2 border-popover bg-primary" /> : null}
    </View>
  );
  const open = () => {
    haptics.select();
    onOpen();
  };
  if (mode === 'pill') {
    return (
      <View pointerEvents="box-none" className="absolute inset-x-0 items-center px-4" style={{ bottom: insets.bottom + 84 }}>
        <View className="flex-row items-center gap-1 rounded-full border border-border bg-popover p-1" style={{ boxShadow: material.cardShadow }}>
          <Pressable onPress={open} accessibilityRole="button" className="min-h-11 flex-row items-center gap-2 rounded-full pl-1 pr-3 active:bg-muted">
            {mark(true)}
            <Text className="text-sm font-medium text-foreground">{waiting ? `${label} replied` : `Back to ${label}`}</Text>
          </Pressable>
          <Pressable onPress={onDismiss} accessibilityRole="button" accessibilityLabel="Dismiss" hitSlop={6} className="h-9 w-9 items-center justify-center rounded-full active:bg-muted">
            <X size={16} className="text-muted-foreground" />
          </Pressable>
        </View>
      </View>
    );
  }
  const spot = bubbleSpot();
  const below = bubbleMenuBelow(spot, insets.bottom + 92, BUBBLE, frame.height);
  // The gap from the screen's bottom to the bubble's bottom edge, where it sits now.
  const home = insets.bottom + 92 + spot.lift;
  const swap = bubbleMenuChoices(choices, helper);
  const close = () => {
    setMenu(false);
    haptics.remove();
    onDismiss();
  };
  return (
    <>
    {/* A tap anywhere else puts the hold menu away. */}
    {menu ? <Pressable className="absolute inset-0" onPress={() => setMenu(false)} accessibilityLabel="Close the menu" /> : null}
    <DraggableBubble
      label={waiting ? `${label} replied, open it` : `Open ${label}`}
      onOpen={() => {
        setMenu(false);
        open();
      }}
      onHold={() => {
        haptics.commit();
        setMenu(true);
      }}
      onDragStart={() => setMenu(false)}
      shadow={material.cardShadow}
      face={mark(false)}
    >
      {/* Its own small x puts the bubble away; the chat stays behind the +. */}
      <Pressable
        onPress={() => {
          haptics.remove();
          onDismiss();
        }}
        accessibilityRole="button"
        accessibilityLabel="Close the bubble"
        hitSlop={12}
        className="absolute -left-1.5 -top-1.5 h-6 w-6 items-center justify-center rounded-full border border-border bg-popover active:bg-muted"
      >
        <X size={12} className="text-muted-foreground" />
      </Pressable>
    </DraggableBubble>
    {menu ? (
      <View
        className="absolute w-56 gap-0.5 rounded-2xl border border-border bg-popover p-1.5"
        style={[
          { boxShadow: material.cardShadow },
          below ? { top: frame.height - home + 8 } : { bottom: home + BUBBLE + 8 },
          spot.side === 'left' ? { left: BUBBLE_EDGE } : { right: BUBBLE_EDGE },
        ]}
        accessibilityRole="menu"
      >
        {swap.map((c) => (
          <SheetMenuItem
            key={c.helper ?? 'rooftap'}
            compact
            onPress={() => {
              haptics.select();
              setMenu(false);
              openChatChoice(c);
            }}
            icon={c.helper ? <LeadingTile sectionId={c.helper} Icon={sectionIconFor(c.helper)} size="sm" /> : <RooftapTile size="sm" />}
            label={c.label}
          />
        ))}
        {swap.length ? <SheetMenuDivider className="mx-2.5" /> : null}
        <SheetMenuItem
          compact
          onPress={close}
          icon={
            <View className="h-7 w-7 items-center justify-center">
              <X size={16} className="text-muted-foreground" />
            </View>
          }
          label="Close"
        />
      </View>
    ) : null}
    </>
  );
}

const BUBBLE = 56;
const BUBBLE_EDGE = 12;
/** Room kept free above the bubble's highest spot (under the status bar). */
const BUBBLE_TOP_ROOM = 72;

/**
 * The chat bubble: a tap opens the chat; a drag moves it, and on letting go
 * it snaps to the nearer side, at the height it was let go (core snapBubble),
 * and stays there while the app is open. A still hold opens its menu
 * (`onHold`). Its children (the x, the menu) ride along.
 */
function DraggableBubble({
  label,
  onOpen,
  onHold,
  onDragStart,
  shadow,
  face,
  children,
}: {
  label: string;
  onOpen: () => void;
  onHold: () => void;
  onDragStart: () => void;
  shadow: string | undefined;
  face: React.ReactNode;
  children: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const frame = useSafeAreaFrame();
  const bottom = insets.bottom + 92;
  // Across: 0 is the right edge spot, -travel the left one. Up: lift in px, negative translateY.
  const travel = frame.width - BUBBLE - BUBBLE_EDGE * 2;
  const maxLift = frame.height - insets.top - bottom - BUBBLE - BUBBLE_TOP_ROOM;
  const start = bubbleSpot();
  const x = useSharedValue(start.side === 'left' ? -travel : 0);
  const y = useSharedValue(-Math.min(start.lift, Math.max(maxLift, 0)));
  const from = useSharedValue({ x: 0, y: 0 });
  const lifted = useSharedValue(0);
  const settle = React.useCallback(
    (centerX: number, lift: number) => {
      const spot = snapBubble(centerX, frame.width, lift, maxLift);
      setBubbleSpot(spot);
      haptics.select();
      x.value = withTiming(spot.side === 'left' ? -travel : 0, { duration: 220, easing: Easing.out(Easing.cubic) });
      y.value = withTiming(-spot.lift, { duration: 220, easing: Easing.out(Easing.cubic) });
    },
    [frame.width, maxLift, travel, x, y]
  );
  const pickUp = React.useCallback(() => {
    haptics.select();
    onDragStart();
  }, [onDragStart]);
  const gesture = React.useMemo(() => {
    const drag = Gesture.Pan()
      .minDistance(8)
      .onStart(() => {
        'worklet';
        from.value = { x: x.value, y: y.value };
        lifted.value = withTiming(1, { duration: 120 });
        runOnJS(pickUp)();
      })
      .onUpdate((e) => {
        'worklet';
        x.value = from.value.x + e.translationX;
        y.value = from.value.y + e.translationY;
      })
      .onEnd(() => {
        'worklet';
        // The bubble's centre across the screen, from its right-edge home.
        const centerX = frame.width - BUBBLE_EDGE - BUBBLE / 2 + x.value;
        runOnJS(settle)(centerX, -y.value);
      })
      .onFinalize(() => {
        'worklet';
        lifted.value = withTiming(0, { duration: 160 });
      });
    const tap = Gesture.Tap().onEnd((_e, ok) => {
      'worklet';
      if (ok) runOnJS(onOpen)();
    });
    // A still hold: the menu. Moving first makes it a drag instead.
    const hold = Gesture.LongPress()
      .minDuration(400)
      .maxDistance(8)
      .onStart(() => {
        'worklet';
        runOnJS(onHold)();
      });
    return Gesture.Race(drag, hold, tap);
  }, [frame.width, from, lifted, onHold, onOpen, pickUp, settle, x, y]);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: 1 + 0.08 * lifted.value }],
  }));
  return (
    <Animated.View pointerEvents="box-none" className="absolute" style={[{ right: BUBBLE_EDGE, bottom }, style]}>
      <GestureDetector gesture={gesture}>
        <View
          accessible
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityHint="Drag to move it, hold for other chats"
          accessibilityActions={[{ name: 'activate' }, { name: 'longpress', label: 'Other chats' }]}
          onAccessibilityAction={(e) => {
            if (e.nativeEvent.actionName === 'activate') onOpen();
            else if (e.nativeEvent.actionName === 'longpress') onHold();
          }}
          className="h-14 w-14 items-center justify-center rounded-full border border-border bg-popover"
          style={{ boxShadow: shadow }}
        >
          {face}
        </View>
      </GestureDetector>
      {children}
    </Animated.View>
  );
}

/**
 * The pop-up's list of chats: the Household thread, kept chats, open quick
 * asks and the latest closed ones, the same rows as the Assistant space.
 * Paints from the device's cache at once and refreshes from the server.
 */
function PopupChats({
  currentId,
  onPick,
  onAll,
  onScrollY,
}: {
  currentId: string | null;
  onPick: (id: string) => void;
  onAll: () => void;
  onScrollY: (y: number) => void;
}) {
  const { sections, error } = usePopupChats(assistantApi);
  return (
    <ScrollView
      className="flex-1"
      contentContainerClassName="gap-4 px-4 py-3"
      keyboardShouldPersistTaps="handled"
      scrollEventThrottle={16}
      onScroll={(e) => onScrollY(e.nativeEvent.contentOffset.y)}
    >
      {error && <Text className="px-1 text-sm text-muted-foreground">{error}</Text>}
      {sections.length === 0 && !error && (
        <Text className="px-1 py-10 text-center text-sm text-muted-foreground">No chats yet. Ask something and it shows here.</Text>
      )}
      {sections.map((section) => (
        <View key={section.label} className="gap-2">
          <Text className="px-1 text-micro-label uppercase text-muted-foreground">{section.label}</Text>
          <ListGroup>
            {section.rows.map((c) => (
              <ConversationRow key={c.id} conversation={c} current={c.id === currentId} onPress={() => onPick(c.id)} />
            ))}
          </ListGroup>
        </View>
      ))}
      <Button variant="ghost" onPress={onAll} className="h-11 self-center px-3.5">
        <Text className="text-sm font-medium text-foreground">All chats</Text>
      </Button>
    </ScrollView>
  );
}

/**
 * The card itself: grows from the + (scaling up from its bottom centre while
 * the +'s coral fades into the glass), and shrinks back into it. Its own
 * Modal window, so like BottomSheet it needs its own gesture root, sizes
 * itself to the app frame and lifts over the keyboard (use-keyboard-offset).
 */
/** The chat's header, body and edge, each drawn from the slot on its own, so a hop or a new message never redraws the card. */
function SlotHeader({ slot }: { slot: PopupSlot<PopupContent> }) {
  return <>{usePopupSlotValue(slot)?.header ?? null}</>;
}
function SlotBody({ slot }: { slot: PopupSlot<PopupContent> }) {
  const content = usePopupSlotValue(slot);
  React.useEffect(() => perfMark('helper:card-shows', String(content?.key)), [content?.key]);
  return <>{content?.body ?? null}</>;
}
function SlotEdge({ slot, active, fill }: { slot: PopupSlot<PopupContent>; active: boolean; fill: string }) {
  const pace = usePopupSlotValue(slot)?.pace ?? 'rest';
  return <SpectrumEdge pace={pace} active={active} radius={28} fill={fill} />;
}

/*
 * The card renders again only when it opens or closes (or the frame, theme or
 * motion setting changes), never on a hop or a message: what changes inside
 * comes from the slot through SlotHeader, SlotBody and SlotEdge. Each render
 * of an animated view hands React its animated style again, and on a phone a
 * render landing right after a hop could leave the card at its closed values
 * (gone, though its window still took taps).
 */
const PopupSurface = React.memo(function PopupSurface({
  slot,
  open,
  onMinimize,
  scrollY,
}: {
  /** What the thread on show hands the card: its header, body, edge pace and sideways swipe. */
  slot: PopupSlot<PopupContent>;
  open: boolean;
  /** How far the body is scrolled; a drag down on the body closes the card only from the top. */
  scrollY: SharedValue<number>;
  onMinimize: () => void;
}) {
  const [visible, setVisible] = React.useState(open);
  const progress = useSharedValue(0);
  const drag = useSharedValue(0);
  const hide = React.useCallback(() => setVisible(false), []);

  React.useEffect(() => {
    if (open) {
      setVisible(true);
      drag.value = 0;
      progress.value = withTiming(1, { duration: MOTION_DURATIONS_MS.slow, easing: SWIFT_OUT });
    } else {
      Keyboard.dismiss();
      progress.value = withTiming(0, { duration: MOTION_DURATIONS_MS.exit, easing: EASE_IN }, (finished) => {
        if (finished) runOnJS(hide)();
      });
    }
  }, [open, progress, drag, hide]);

  // Closed (and its exit played out), the card is not mounted at all: its
  // keyboard listeners and animated styles run only while it shows. A
  // closed Modal draws nothing either, so this changes nothing on screen.
  if (!visible) return null;
  return <PopupCard slot={slot} scrollY={scrollY} onMinimize={onMinimize} progress={progress} drag={drag} />;
});

/** The open card (PopupSurface mounts it while it shows, through the exit). */
function PopupCard({
  slot,
  onMinimize,
  scrollY,
  progress,
  drag,
}: {
  slot: PopupSlot<PopupContent>;
  scrollY: SharedValue<number>;
  onMinimize: () => void;
  /** 0 closed to 1 open, run by PopupSurface. */
  progress: SharedValue<number>;
  /** How far the card is dragged down. */
  drag: SharedValue<number>;
}) {
  const frame = useSafeAreaFrame();
  const insets = useSafeAreaInsets();
  const material = useThemeMaterial();
  const still = useStillMotion();
  const keyboardOffset = useKeyboardOffset(insets.bottom);
  // The card's height follows where the keyboard is going, not each frame of
  // it: a card resized every frame reflows the whole chat and the messages
  // jump. Rising, it takes its short height at the start and slides up;
  // falling, it slides down and takes its full height at the end.
  const sizedFor = useSharedValue(0);
  const bottomInset = insets.bottom;
  useKeyboardHandler(
    {
      onStart: (e) => {
        'worklet';
        if (e.height > 0) sizedFor.value = Math.max(0, e.height - bottomInset);
      },
      onEnd: (e) => {
        'worklet';
        sizedFor.value = Math.max(0, e.height - bottomInset);
      },
    },
    [bottomInset]
  );
  const restingHeight = Math.min(frame.height * 0.74, frame.height - insets.top - insets.bottom - 40);
  // From the card's resting bottom edge up to the +'s centre.
  const toFab = FAB_CENTER_FROM_BOTTOM - CARD_GAP;

  // Sideways on the header hops to the next or previous chat, like turning a page (when the chat on show offers one).
  const swipe = React.useCallback((step: 1 | -1) => slot.get()?.onSwipe?.(step), [slot]);
  // The host passes a fresh onMinimize: the gestures call the latest one, so
  // they are built once, not on every streamed word.
  const minimize = useLatestCallback(onMinimize);
  const headerGesture = React.useMemo(() => {
    const headerDrag = Gesture.Pan()
      .activeOffsetY(10)
      .failOffsetX([-20, 20])
      .onUpdate((event) => {
        'worklet';
        drag.value = Math.max(0, event.translationY);
      })
      .onEnd((event) => {
        'worklet';
        if (event.translationY > DISMISS_PX || event.velocityY > DISMISS_VELOCITY) runOnJS(minimize)();
        else drag.value = withTiming(0, { duration: MOTION_DURATIONS_MS.base, easing: SWIFT_OUT });
      });

    const headerSwipe = Gesture.Pan()
      .activeOffsetX([-24, 24])
      .failOffsetY([-14, 14])
      .onEnd((event) => {
        'worklet';
        if (event.translationX < -60 || event.velocityX < -600) runOnJS(swipe)(1);
        else if (event.translationX > 60 || event.velocityX > 600) runOnJS(swipe)(-1);
      });
    return Gesture.Race(headerDrag, headerSwipe);
  }, [drag, minimize, swipe]);

  // The same drag anywhere on the body, once nothing above is left to scroll
  // to (an empty ask never scrolls). It decides by hand: down from the top
  // takes over (the scroll view lets go), anything else is left to the
  // scroll view and the rows' own swipes.
  const touchStart = useSharedValue({ x: 0, y: 0 });
  const bodyDrag = React.useMemo(
    () =>
      Gesture.Pan()
        .manualActivation(true)
        .onTouchesDown((e) => {
          'worklet';
          const t = e.allTouches[0];
          if (t) touchStart.value = { x: t.absoluteX, y: t.absoluteY };
        })
        .onTouchesMove((e, state) => {
          'worklet';
          const t = e.allTouches[0];
          if (!t) return;
          const dx = t.absoluteX - touchStart.value.x;
          const dy = t.absoluteY - touchStart.value.y;
          if (scrollY.value > 1 || dy < -8 || Math.abs(dx) > 16) state.fail();
          else if (dy > 12 && dy > Math.abs(dx) * 1.5) state.activate();
        })
        .onUpdate((event) => {
          'worklet';
          drag.value = Math.max(0, event.translationY);
        })
        .onEnd((event) => {
          'worklet';
          if (event.translationY > DISMISS_PX || event.velocityY > DISMISS_VELOCITY) runOnJS(minimize)();
          else drag.value = withTiming(0, { duration: MOTION_DURATIONS_MS.base, easing: SWIFT_OUT });
        }),
    [touchStart, scrollY, drag, minimize]
  );

  const scrimStyle = useAnimatedStyle(() => ({ opacity: progress.value * Math.max(0, 1 - drag.value / restingHeight) }));
  const cardStyle = useAnimatedStyle(() => {
    const p = progress.value;
    const lift = keyboardOffset.value;
    const room = frame.height - insets.top - 12 - (insets.bottom + CARD_GAP + Math.max(lift, sizedFor.value));
    const height = Math.min(restingHeight, room);
    if (still) return { height, opacity: p, transform: [{ translateY: drag.value - lift }] };
    return {
      height,
      opacity: interpolate(p, [0, 0.15, 1], [0, 1, 1]),
      borderRadius: interpolate(p, [0, 0.5, 1], [40, 28, 28]),
      transform: [
        { translateY: drag.value - lift - toFab * (1 - p) },
        { scale: interpolate(p, [0, 1], [0.08, 1]) },
      ],
    };
  });
  // The +'s coral, fading into the glass while the card is still small. It is
  // gone by a quarter of the way so a stalled first frame (the Modal's new
  // window on Android, a busy thread right after the hold) never holds a
  // full-size coral card.
  const fabTintStyle = useAnimatedStyle(() => ({ opacity: still ? 0 : interpolate(progress.value, [0, 0.25], [1, 0], 'clamp') }));

  return (
    <Modal transparent visible animationType="none" onRequestClose={onMinimize} statusBarTranslucent navigationBarTranslucent>
      <GestureHandlerRootView
        style={frame.height > 0 ? { position: 'absolute', left: 0, top: 0, width: frame.width, height: frame.height } : { flex: 1 }}
      >
        <Animated.View style={scrimStyle} className="absolute inset-0 bg-black/40">
          <Pressable onPress={onMinimize} accessibilityLabel="Minimise" className="flex-1" />
        </Animated.View>
        <Animated.View
          accessibilityViewIsModal
          style={[
            cardStyle,
            {
              position: 'absolute',
              left: CARD_GAP,
              right: CARD_GAP,
              bottom: insets.bottom + CARD_GAP,
              transformOrigin: 'bottom',
              boxShadow: material.cardShadow,
            },
          ]}
          className="overflow-hidden rounded-[28px]"
        >
          {/* Hearth §13 "Living edge": the Rooftap spectrum round the card, turning faster while Rooftap works. */}
          <SlotEdge slot={slot} active fill={material.glassBg} />
          <GestureDetector gesture={headerGesture}>
            <View className="border-b border-border">
              <View className="items-center pb-1 pt-2.5">
                <View className="h-1.5 w-10 rounded-full bg-foreground/20" />
              </View>
              <SlotHeader slot={slot} />
            </View>
          </GestureDetector>
          <GestureDetector gesture={bodyDrag}>
            <View className="flex-1">
              <SlotBody slot={slot} />
            </View>
          </GestureDetector>
          {/* Hidden until the animated style lands: a Modal's first frame can draw before it does. */}
          <Animated.View pointerEvents="none" className="absolute inset-0 bg-primary" style={[{ opacity: 0 }, fabTintStyle]} />
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
}
