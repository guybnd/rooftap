// The add and edit item sheet (Hearth §7 E1-E4, the "quick line that grows"
// design). One component for every module's item: a tinted title band that
// states the item, then either
//   - the quick line (adding): the title over a few chips sitting on the
//     keyboard. A chip swaps the keyboard for its editor in a tray of the
//     keyboard's own height, so the sheet never jumps. "More" grows the
//     sheet into the list.
//   - the list (adding with More, and always when editing): one ListGroup of
//     PropertyRows that show their value and open in place under themselves.
// Adding ends on Add (or Return). Editing has no Save: every close path
// (Done, backdrop, drag, back) hands the caller `onSubmit`, which writes the
// changes, so an edit saves as you leave it (M4: live controls).
// Web twin: apps/web/src/components/ui/item-sheet.tsx. Values, quick choices
// and the title check come from core's item-sheet.ts.
import * as React from 'react';
import {
  Keyboard,
  Pressable,
  ScrollView,
  Text as RNText,
  TextInput,
  useWindowDimensions,
  View,
  type KeyboardEvent,
  type LayoutChangeEvent,
} from 'react-native';
import { ChevronRight, CircleAlert, Ellipsis, ArrowUp, Lock, Plus, UserRound, X, type LucideIcon } from 'lucide-react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import {
  dialog,
  dueQuickChoices,
  hueSwatch,
  newWordPops,
  wordPopKey,
  wordPopKeys,
  TIME_QUICK_CHOICES,
  timeChoiceLabel,
  todayISO,
  toISODate,
  weekStrip,
  weekStripMonth,
  weekStripOffsetFor,
  ITEM_SHEET_NOT_SET,
  POP_INK,
  VAPOR,
} from '@homeup/core';
import { cn } from '../lib/cn';
import { stickerStyle } from '../lib/sticker-style';
import { commit, select, tick, warn } from '../lib/haptics';
import { useStillMotion, useThemeMaterial } from '../theme/theme-provider';
import { notePopSlapField, usePopSlapHeld } from './pop-lift';
import { BottomSheet } from './bottom-sheet';
import { BottomSheetScrollView } from './bottom-sheet-scroll-view';
import { Button } from './button';
import { LeadingTile, type LeadingTileIcon } from './leading-tile';
import { ListGroup, ListItem, ListItemBody, ListItemContent, ListItemLeading, ListItemTrailing } from './list-item';
import { MonthDatePicker } from './month-date-picker';
import { Text } from './text';
import { TimePicker } from './time-picker';
import { WordPop } from './word-pop';
import { Switch } from './switch';

/** Body's resting cap in list mode, as a fraction of the window. */
const BODY_REST_FRACTION = 0.62;
const BODY_MIN_HEIGHT = 180;
/** Tray height before the keyboard has ever been seen this session. */
const DEFAULT_TRAY_HEIGHT = 280;
let lastKeyboardHeight = DEFAULT_TRAY_HEIGHT;
/** The title's padding (px-4 pt-1): where its first letter sits in the field. */
const TITLE_PAD_X = 16;
const TITLE_PAD_TOP = 4;
/** The title's type: the field, and the copies a word pop measures and draws. */
const TITLE_TEXT = 'font-heading text-display';
let nextPopId = 0;

/** A title word popping as it lights (Hearth §8 "Word pop"), with the title as it was then. */
interface TitlePopShot {
  id: number;
  /** The word's key (core wordPopKey): its twin in the field hides while it pops. */
  key: string;
  title: string;
  start: number;
  end: number;
}

/** A chip on the quick line. Its editor opens in the tray. */
export interface ItemSheetQuickField {
  id: string;
  /** The chip's words: the field's value ("Tomorrow", "Guy"). */
  label: string;
  /** Small leading glyph or face. */
  icon?: React.ReactNode;
  /** The value differs from "nothing set" (draws the chip in its set state). */
  set?: boolean;
  /** Words in the title set this value: the chip lights with them. */
  lit?: boolean;
  /** The tray's heading ("Due"). */
  trayLabel: string;
  editor: React.ReactNode;
}

/** Words in the title that set a field: lit in place (core matchTitleWords). */
export interface ItemSheetTitleMark {
  start: number;
  end: number;
}

export interface ItemSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 'add' starts on the quick line (when there are quick fields); 'edit' starts on the list and saves on close. */
  mode: 'add' | 'edit';
  /** The item's section: its leading tile heads the band (E1). */
  section?: { id: string; Icon: LeadingTileIcon };
  /** Replaces the section tile, for items with their own glyph (grocery, recipe). */
  glyph?: React.ReactNode;
  /** "New to-do" or "To-do". */
  heading: string;
  /** One line of facts under the heading ("Household"). */
  caption?: string;
  title: string;
  onTitleChange: (title: string) => void;
  titlePlaceholder: string;
  /** Said under the title, in the danger tone (core itemTitleError). */
  titleError?: string | null;
  /** Bump to nudge the band and fire warn() (each failed add). */
  nudge?: number;
  /** Extra band content under the title (a Hero amount, a count). */
  bandExtra?: React.ReactNode;
  /** The word on the edit sheet's close button. "Close" where the band has a Done move (S3), so the two never read the same. */
  closeLabel?: string;
  /** Fields the title's words set (core matchTitleWords). */
  /** Words in the title that set a field, drawn lit on the words themselves. */
  titleMarks?: readonly ItemSheetTitleMark[];
  /** The quick line's chips. Without them an add opens on the list. */
  quickFields?: ItemSheetQuickField[];
  /** The list: PropertyGroups. */
  children: React.ReactNode;
  /** Add: the Add button or Return. Edit: every close path. */
  onSubmit: () => void;
  /** "Add to-do". Unused when editing. */
  submitLabel?: string;
  /** Edit only: a Delete row, alone at the end (E4), confirmed here. */
  onDelete?: () => void;
  deleteLabel?: string;
  deleteConfirmTitle?: string;
  deleteConfirmMessage?: string;
}

export function ItemSheet({
  open,
  onOpenChange,
  mode,
  section,
  glyph,
  heading,
  caption,
  title,
  onTitleChange,
  titlePlaceholder,
  titleError,
  nudge = 0,
  bandExtra,
  closeLabel = 'Done',
  titleMarks,
  quickFields,
  children,
  onSubmit,
  submitLabel = 'Add',
  onDelete,
  deleteLabel = 'Delete',
  deleteConfirmTitle,
  deleteConfirmMessage,
}: ItemSheetProps) {
  const editing = mode === 'edit';
  const hasQuick = !editing && !!quickFields && quickFields.length > 0;
  const [expanded, setExpanded] = React.useState(!hasQuick);
  const [tray, setTray] = React.useState<string | null>(null);
  const [trayHeight, setTrayHeight] = React.useState(lastKeyboardHeight);
  const titleRef = React.useRef<TextInput>(null);
  const pop = useThemeMaterial().pop;
  // Pop: the words have lifted off the field as a sticker, so the field is empty under it.
  const wordsGone = usePopSlapHeld() && !editing;
  const { height: windowHeight } = useWindowDimensions();
  const still = useStillMotion();

  // Words that start setting a field pop as they light (Hearth §8 "Word
  // pop"): tick() always, the rainbow fill and pop unless motion is still. Words already
  // lit when the sheet opens (a kept draft) stay quiet.
  const [pops, setPops] = React.useState<TitlePopShot[]>([]);
  const [titleWidth, setTitleWidth] = React.useState(0);
  const popKeys = React.useRef<string[] | null>(null);
  React.useEffect(() => {
    if (!open) {
      popKeys.current = null;
      setPops([]);
      return;
    }
    const marks = titleMarks ?? [];
    const before = popKeys.current;
    popKeys.current = wordPopKeys(title, marks);
    if (before === null) return;
    const fresh = newWordPops(before, title, marks);
    if (!fresh.length) return;
    tick();
    if (still) return;
    setPops((now) => [...now, ...fresh.map((m) => ({ id: ++nextPopId, key: wordPopKey(title, m), title, start: m.start, end: m.end }))]);
  }, [open, title, titleMarks, still]);
  const popDone = React.useCallback((id: number) => setPops((now) => now.filter((p) => p.id !== id)), []);

  // Remember the keyboard's height so the tray can take its exact place.
  const keyboardUp = React.useRef(false);
  React.useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', (e: KeyboardEvent) => {
      keyboardUp.current = true;
      const h = Math.round(e.endCoordinates.height);
      if (h > 120) {
        lastKeyboardHeight = h;
        setTrayHeight(h);
      }
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => {
      keyboardUp.current = false;
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  // A failed add nudges the band sideways and fires warn().
  const shake = useSharedValue(0);
  const lastNudge = React.useRef(nudge);
  React.useEffect(() => {
    if (nudge === lastNudge.current) return;
    lastNudge.current = nudge;
    warn();
    if (still) return;
    shake.value = withSequence(
      withTiming(-6, { duration: 50 }),
      withTiming(6, { duration: 70 }),
      withTiming(-3, { duration: 60 }),
      withTiming(0, { duration: 60 })
    );
  }, [nudge, still, shake]);
  const bandStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));

  // The list rests at most at 62% of the window. With the keyboard up the
  // sheet takes the space above it (BottomSheet keyboardGrows) and the list
  // shrinks to fit under the band, so More shows rows, not one.
  const bodyStyle = { flexShrink: 1, maxHeight: Math.max(BODY_MIN_HEIGHT, windowHeight * BODY_REST_FRACTION) };

  const requestClose = React.useCallback(() => {
    if (editing) onSubmit();
    else onOpenChange(false);
  }, [editing, onSubmit, onOpenChange]);

  // A tap outside first puts the keyboard (or a chip's tray) away and lets
  // the sheet settle at the bottom. The next tap outside closes it.
  const backdropPress = () => {
    if (keyboardUp.current || tray) {
      Keyboard.dismiss();
      setTray(null);
      return;
    }
    requestClose();
  };

  const submit = React.useCallback(() => {
    if (!editing) commit();
    // Pop: a new thing flies out of this field onto the list (pop-lift.tsx), so the field says where it is.
    const field = titleRef.current;
    if (editing || !pop || !field) return onSubmit();
    field.measureInWindow((x, y, width, height) => {
      if (width > 0) notePopSlapField({ x, y, width, height });
      onSubmit();
    });
  }, [editing, onSubmit, pop]);

  const openTray = (id: string) => {
    select();
    if (tray === id) {
      setTray(null);
      titleRef.current?.focus();
      return;
    }
    Keyboard.dismiss();
    setTray(id);
  };

  // More keeps you typing: the list grows under the title and the keyboard
  // stays (or comes back from a tray) on the title.
  const grow = () => {
    select();
    setTray(null);
    setExpanded(true);
    requestAnimationFrame(() => titleRef.current?.focus());
  };

  const requestDelete = () => {
    if (!onDelete) return;
    dialog.alert(deleteConfirmTitle ?? `${deleteLabel}?`, deleteConfirmMessage ?? "This can't be undone.", [
      { text: 'Cancel', style: 'cancel' },
      { text: deleteLabel, style: 'destructive', onPress: onDelete },
    ]);
  };

  const trayField = tray ? quickFields?.find((f) => f.id === tray) : undefined;
  const trayContext = React.useMemo(
    () => ({
      close: () => {
        setTray(null);
        titleRef.current?.focus();
      },
    }),
    []
  );

  return (
    <BottomSheet
      open={open}
      onOpenChange={(next) => (next ? onOpenChange(true) : requestClose())}
      keyboardGrows
      onBackdropPress={backdropPress}
      className="max-h-[92%]"
    >
      <View style={{ flexShrink: 1 }}>
        {/* The band: what the item is, and where you type its name. */}
        <Animated.View
          style={bandStyle}
          className={cn('border-b bg-muted/50', titleError ? 'border-destructive' : 'border-border')}
        >
          <View className="flex-row items-center gap-3 px-4 pb-1.5 pt-1">
            {glyph ?? (section ? <LeadingTile sectionId={section.id} Icon={section.Icon} size="md" /> : null)}
            <View className="min-w-0 flex-1">
              <Text numberOfLines={1} className="text-body font-semibold text-foreground">
                {heading}
              </Text>
              {!!caption && (
                <Text numberOfLines={1} className="text-caption text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
                  {caption}
                </Text>
              )}
            </View>
            {editing ? (
              <Button variant="ghost" size="sm" onPress={requestClose}>
                {closeLabel}
              </Button>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close"
                onPress={requestClose}
                className="h-11 w-11 items-center justify-center"
              >
                <X size={18} className="text-muted-foreground" />
              </Pressable>
            )}
          </View>
          <View onLayout={(e: LayoutChangeEvent) => setTitleWidth(e.nativeEvent.layout.width)}>
          <TextInput
            ref={titleRef}
            // The text comes as spans (not `value`) so title words can light
            // up; always spans, so the field never swaps modes mid-typing.
            // A title is one line of words: a pasted line break becomes a space.
            onChangeText={(next) => onTitleChange(next.replace(/\s*\n+\s*/g, ' '))}
            placeholder={titlePlaceholder}
            accessibilityLabel={heading}
            autoFocus={!editing && hasQuick}
            // A long title wraps and reads from its first word (HOUP-742): a
            // one-line field opened scrolled to its end ("tment ... again").
            // Return still adds or closes (submitBehavior), never a new line.
            multiline
            scrollEnabled={false}
            returnKeyType={editing ? 'done' : 'send'}
            submitBehavior={editing ? 'blurAndSubmit' : 'submit'}
            onSubmitEditing={editing ? undefined : submit}
            onFocus={() => setTray(null)}
            className="px-4 pb-3 pt-1 font-heading text-display text-foreground placeholder:text-muted-foreground"
            style={wordsGone ? { opacity: 0 } : undefined}
          >
            <TitleSpans title={title} marks={titleMarks ?? []} popping={pops} />
          </TextInput>
          {/* Over the title: each popping word's copy, while its twin in the field hides. */}
          {titleWidth > 0 &&
            pops.map((p) => <TitlePop key={p.id} shot={p} fieldWidth={titleWidth} onDone={popDone} />)}
          </View>
          {!!titleError && (
            <View className="flex-row items-center gap-1.5 px-4 pb-3" accessibilityLiveRegion="polite">
              <CircleAlert size={14} className="text-destructive" />
              <Text className="text-caption font-medium text-destructive">{titleError}</Text>
            </View>
          )}
          {bandExtra}
        </Animated.View>

        {!expanded ? (
          <>
            {/* The quick line: chips on the keyboard, then Add. */}
            <View className="flex-row items-center gap-1.5 px-3 py-2">
              <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerClassName="gap-1.5 pr-2">
                {quickFields!.map((f) => (
                  <Chip key={f.id} label={f.label} icon={f.icon} on={tray === f.id} lit={f.lit} set={f.set} onPress={() => openTray(f.id)} />
                ))}
                <Chip label="More" icon={<Ellipsis size={14} className="text-muted-foreground" />} ghost onPress={grow} accessibilityHint="Shows every field" />
              </ScrollView>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={submitLabel}
                onPress={submit}
                className="h-11 w-11 items-center justify-center rounded-full bg-primary"
              >
                <ArrowUp size={20} className="text-primary-foreground" />
              </Pressable>
            </View>
            {trayField && (
              <View style={{ height: trayHeight }} className="border-t border-border">
                <View className="flex-row items-center px-4 pb-1 pt-3">
                  <Text className="flex-1 text-body font-semibold text-foreground">{trayField.trayLabel}</Text>
                  <Button variant="ghost" size="sm" onPress={trayContext.close}>
                    Keyboard
                  </Button>
                </View>
                <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="gap-3 px-4 pb-4">
                  <TrayContext.Provider value={trayContext}>{trayField.editor}</TrayContext.Provider>
                </ScrollView>
              </View>
            )}
          </>
        ) : (
          <>
            <BottomSheetScrollView style={bodyStyle} contentContainerClassName="gap-3 px-3 py-3" keyboardShouldPersistTaps="handled">
              {children}
              {editing && onDelete && (
                <ListGroup>
                  <ListItem accessibilityRole="button" onPress={requestDelete} className="items-center">
                    <ListItemContent>
                      <Text className="text-body font-medium text-destructive">{deleteLabel}</Text>
                    </ListItemContent>
                  </ListItem>
                </ListGroup>
              )}
            </BottomSheetScrollView>
            {!editing && (
              <View className="border-t border-border px-3 pb-3 pt-2.5">
                <Button size="lg" className="h-12 rounded-xl" onPress={submit}>
                  {submitLabel}
                </Button>
              </View>
            )}
          </>
        )}
      </View>
    </BottomSheet>
  );
}

/** The title as spans, with the matched words lit like their chip. */
function TitleSpans({
  title,
  marks,
  popping,
}: {
  title: string;
  marks: readonly ItemSheetTitleMark[];
  /** Words popping over the field right now: drawn clear here so only the copy shows. */
  popping: readonly { key: string }[];
}) {
  const hidden = new Set(popping.map((p) => p.key));
  const spans: React.ReactNode[] = [];
  let at = 0;
  [...marks]
    .sort((a, b) => a.start - b.start)
    .forEach((m, i) => {
      if (m.start < at) return;
      if (m.start > at) spans.push(title.slice(at, m.start));
      spans.push(
        <RNText key={i} className={hidden.has(wordPopKey(title, m)) ? 'text-transparent' : 'bg-primary/15 text-primary'}>
          {title.slice(m.start, m.end)}
        </RNText>
      );
      at = m.end;
    });
  if (at < title.length) spans.push(title.slice(at));
  return <>{spans}</>;
}

/**
 * One word's pop. A TextInput can't say where its words sit, so this first
 * measures the title up to the word's end, the word and the whole title in
 * hidden text of the same type, then draws the popping copy right over the word.
 * A title that wraps lights without the pop.
 */
function TitlePop({ shot, fieldWidth, onDone }: { shot: TitlePopShot; fieldWidth: number; onDone: (id: number) => void }) {
  const [size, setSize] = React.useState<{ upTo?: number; word?: number; height?: number; full?: number }>({});
  const parts = [
    ['upTo', shot.title.slice(0, shot.end)],
    ['word', shot.title.slice(shot.start, shot.end)],
    ['full', shot.title],
  ] as const;
  const { upTo, word, height, full } = size;
  if (upTo === undefined || word === undefined || height === undefined || full === undefined) {
    return (
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: 4000, opacity: 0 }} importantForAccessibility="no-hide-descendants">
        {parts.map(([key, text]) => (
          <View key={key} style={{ flexDirection: 'row' }}>
            <RNText
              numberOfLines={1}
              className={TITLE_TEXT}
              onLayout={(e: LayoutChangeEvent) => {
                const { width, height: h } = e.nativeEvent.layout;
                setSize((now) => ({ ...now, [key]: width, ...(key === 'word' ? { height: h } : null) }));
              }}
            >
              {text}
            </RNText>
          </View>
        ))}
      </View>
    );
  }
  // The title wraps (HOUP-742): a title wider than the field has its words
  // on lines this one-line measure can't place, so the word just lights.
  if (full > fieldWidth - TITLE_PAD_X * 2) return <PopSkip onSkip={() => onDone(shot.id)} />;
  const x = TITLE_PAD_X + upTo - word;
  // Partly scrolled out of the field: let it just light.
  if (x < TITLE_PAD_X - 1 || x + word > fieldWidth - TITLE_PAD_X + 1) {
    return <PopSkip onSkip={() => onDone(shot.id)} />;
  }
  return (
    <WordPop
      text={shot.title.slice(shot.start, shot.end)}
      x={x}
      y={TITLE_PAD_TOP}
      width={word}
      height={height}
      textClassName={TITLE_TEXT}
      onDone={() => onDone(shot.id)}
    />
  );
}

function PopSkip({ onSkip }: { onSkip: () => void }) {
  React.useEffect(() => onSkip(), [onSkip]);
  return null;
}

function Chip({
  label,
  icon,
  on,
  lit,
  set,
  ghost,
  onPress,
  accessibilityHint,
}: {
  label: string;
  icon?: React.ReactNode;
  on?: boolean;
  lit?: boolean;
  set?: boolean;
  ghost?: boolean;
  onPress: () => void;
  accessibilityHint?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: on }}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      hitSlop={{ top: 6, bottom: 6 }}
      className={cn(
        'h-9 flex-row items-center gap-1.5 rounded-full border px-3',
        on || lit ? 'border-primary/45 bg-primary/10' : 'border-border bg-card',
        ghost && 'border-dashed'
      )}
    >
      {icon}
      <Text
        numberOfLines={1}
        className={cn('text-caption font-medium', on || lit ? 'text-primary' : set || !ghost ? 'text-foreground' : 'text-muted-foreground')}
      >
        {label}
      </Text>
    </Pressable>
  );
}

// ── The list ─────────────────────────────────────────────────────────────

interface PropertyGroupContextValue {
  openId: string | null;
  setOpenId: (id: string | null) => void;
}
const PropertyGroupContext = React.createContext<PropertyGroupContextValue | null>(null);

/**
 * Inside PropertyRows (an item's sheet): set details come first and the empty
 * ones wait under "Not set" (Guy's pick S3, HOUP-926). A group inside a row's
 * editor turns it off for its own rows.
 */
const SetFirstContext = React.createContext(false);

/** Where a row sits in a set-first group, and how it says whether it holds a value. */
interface RowSlot {
  place: 'set' | 'unset';
  report: (set: boolean) => void;
}
const RowSlotContext = React.createContext<RowSlot | null>(null);
/** S3 mock, a row under "Not set": 44px high, 6px padding, label 14px at 75%. */
const NOT_SET_ROW = { minHeight: 44, paddingVertical: 6 } as const;
const NOT_SET_LABEL = { fontSize: 14, lineHeight: 19, opacity: 0.75 } as const;

/**
 * A ListGroup of PropertyRows where one row is open at a time. Groups in one
 * sheet can share the open row by sharing `openId`/`onOpenIdChange`.
 * In a sheet's PropertyRows the rows with a value (or open) come first and
 * the empty ones follow in a thin "Not set" list (S3).
 */
export function PropertyGroup({
  label,
  children,
}: {
  /** Micro label above the group ("Contract"). */
  label?: string;
  children: React.ReactNode;
}) {
  const shared = React.useContext(PropertyGroupContext);
  const setFirst = React.useContext(SetFirstContext);
  const [ownOpen, setOwnOpen] = React.useState<string | null>(null);
  const value = React.useMemo(
    () => shared ?? { openId: ownOpen, setOpenId: setOwnOpen },
    [shared, ownOpen]
  );
  // Which rows hold nothing, by their place among the children. Not heard from yet counts as set.
  const [empty, setEmpty] = React.useState<Record<string, boolean>>({});
  const reports = React.useRef(new Map<string, (set: boolean) => void>());
  const reportFor = (key: string) => {
    let r = reports.current.get(key);
    if (!r) {
      r = (set: boolean) => setEmpty((now) => (!!now[key] === !set ? now : { ...now, [key]: !set }));
      reports.current.set(key, r);
    }
    return r;
  };
  const items = React.Children.toArray(children).filter(React.isValidElement);
  const inSlot = (place: RowSlot['place'], el: React.ReactElement) => {
    const key = String(el.key);
    return (
      <RowSlotContext.Provider key={key} value={{ place, report: reportFor(key) }}>
        {el}
      </RowSlotContext.Provider>
    );
  };
  const setItems = setFirst ? items.filter((el) => !empty[String(el.key)]) : items;
  const unsetItems = setFirst ? items.filter((el) => empty[String(el.key)]) : [];
  return (
    <View className="gap-1.5">
      {!!label && <Text className="px-1 text-micro-label uppercase text-muted-foreground">{label}</Text>}
      <PropertyGroupContext.Provider value={value}>
        <SetFirstContext.Provider value={false}>
          {setItems.length > 0 && <ListGroup plain>{setFirst ? setItems.map((el) => inSlot('set', el)) : children}</ListGroup>}
          {unsetItems.length > 0 && <NotSetList>{unsetItems.map((el) => inSlot('unset', el))}</NotSetList>}
        </SetFirstContext.Provider>
      </PropertyGroupContext.Provider>
    </View>
  );
}

/** The empty details under the set ones: a quiet dashed list under a "Not set" label (S3 mock: 1.5px dashed, no shadow). */
function NotSetList({ children }: { children: React.ReactNode }) {
  const material = useThemeMaterial();
  return (
    <View className="mt-2 gap-1.5">
      <Text className="px-1 text-micro-label uppercase text-muted-foreground">Not set</Text>
      <View
        className="overflow-hidden rounded-2xl border-dashed border-border"
        style={[{ borderWidth: ITEM_SHEET_NOT_SET.borderPx }, material.pop ? { borderColor: material.scheme === 'dark' ? VAPOR.lavender : POP_INK } : null]}
      >
        <ListGroup bordered={false}>{children}</ListGroup>
      </View>
    </View>
  );
}

/** Lets every PropertyGroup inside share one open row, and puts set details first (S3). ItemSheet callers wrap the list in it. */
export function PropertyRows({
  children,
  openId: openIdProp,
  onOpenIdChange,
}: {
  children: React.ReactNode;
  /** Which row is open, when the sheet opens rows itself (the Later move opens Snooze). */
  openId?: string | null;
  onOpenIdChange?: (id: string | null) => void;
}) {
  const [ownOpenId, setOwnOpenId] = React.useState<string | null>(null);
  const openId = openIdProp !== undefined ? openIdProp : ownOpenId;
  const setOpenId = onOpenIdChange ?? setOwnOpenId;
  const value = React.useMemo(() => ({ openId, setOpenId }), [openId, setOpenId]);
  return (
    <PropertyGroupContext.Provider value={value}>
      <SetFirstContext.Provider value>
        <View className="gap-3">{children}</View>
      </SetFirstContext.Provider>
    </PropertyGroupContext.Provider>
  );
}

const TrayContext = React.createContext<{ close: () => void } | null>(null);

/**
 * Close the row or quick-line tray this editor sits in, after a final choice
 * (a person). A tray hands the keyboard back to the title.
 */
export function useClosePropertyRow(): () => void {
  const ctx = React.useContext(PropertyGroupContext);
  const tray = React.useContext(TrayContext);
  return React.useCallback(() => {
    ctx?.setOpenId(null);
    tray?.close();
  }, [ctx, tray]);
}

export interface PropertyRowProps {
  id: string;
  /** A PropertyIcon or a face. */
  leading: React.ReactNode;
  label: string;
  /** Right-aligned value words (E2). */
  value?: string;
  /** False draws the value muted ("Never", "None"). Default true. */
  valueSet?: boolean;
  /** A small problem with this value, said under the label. */
  error?: string | null;
  /** A control that lives in the row itself (a three-way segment). The row then never opens. */
  control?: React.ReactNode;
  /** The editor that opens under the row. */
  children?: React.ReactNode;
  /**
   * The value said in full under the label while the row is closed and set
   * (the whole note, the files, the latest comment), in place of the short value (S3).
   */
  detail?: React.ReactNode;
  /** While the value is still loading, the row stays in the list it is in, so it never moves (and reloads) on its first empty frame. */
  pending?: boolean;
}

/** A line item that states one property and opens its editor in place (E2, E3). */
export function PropertyRow({ id, leading, label, value, valueSet = true, error, control, children, detail, pending }: PropertyRowProps) {
  const ctx = React.useContext(PropertyGroupContext);
  const isOpen = ctx?.openId === id;
  const opens = !control && children != null;
  // S3: tell a set-first group whether this row holds a value. An open row counts as set, so a
  // row opened from "Not set" moves up with the set ones while you fill it in.
  const slot = React.useContext(RowSlotContext);
  const report = slot?.report;
  const holds = valueSet || isOpen;
  React.useLayoutEffect(() => {
    if (!pending) report?.(holds);
  }, [report, holds, pending]);
  const quiet = slot?.place === 'unset';
  // Only in a sheet's set-first list (S3); a row on its own keeps its short value.
  const showDetail = !!detail && !!slot && valueSet && !isOpen && !quiet;
  const toggle = () => {
    if (!opens || !ctx) return;
    select();
    ctx.setOpenId(isOpen ? null : id);
  };
  return (
    <View>
      <ListItem
        expanded={isOpen}
        onPress={opens ? toggle : undefined}
        disabled={!opens}
        accessibilityRole={opens ? 'button' : undefined}
        accessibilityState={opens ? { expanded: isOpen } : undefined}
        accessibilityLabel={quiet ? `${label}: not set` : value ? `${label}: ${value}` : label}
        className={cn(showDetail ? 'items-start' : 'items-center')}
        style={quiet ? NOT_SET_ROW : undefined}
      >
        <ListItemLeading className="mt-0">{leading}</ListItemLeading>
        <ListItemContent>
          <Text className={quiet ? 'font-medium text-foreground' : 'text-body font-medium text-foreground'} style={quiet ? NOT_SET_LABEL : undefined}>
            {label}
          </Text>
          {!!error && <Text className="text-caption text-destructive">{error}</Text>}
          {showDetail ? <View className="mt-1">{detail}</View> : null}
        </ListItemContent>
        <ListItemTrailing className="mt-0 max-w-[60%]">
          {quiet && !control ? (
            <Plus size={16} className="text-muted-foreground" />
          ) : control ?? (
            <>
              {value != null && !showDetail && (
                <Text
                  numberOfLines={2}
                  style={{ fontVariant: ['tabular-nums'] }}
                  className={cn(
                    'shrink text-right text-body',
                    error ? 'font-medium text-destructive' : isOpen ? 'font-semibold text-primary' : valueSet ? 'font-medium text-foreground' : 'text-muted-foreground'
                  )}
                >
                  {value}
                </Text>
              )}
              {opens && (
                <ChevronRight size={16} className="text-muted-foreground" style={isOpen ? { transform: [{ rotate: '90deg' }] } : undefined} />
              )}
            </>
          )}
        </ListItemTrailing>
      </ListItem>
      {opens && (
        <ListItemBody expanded={isOpen} className="gap-3 bg-muted/40 px-3 pb-3 pl-[52px] pt-1">
          {/* An editor's own rows are not this row: they never report into its list. */}
          <RowSlotContext.Provider value={null}>{children}</RowSlotContext.Provider>
        </ListItemBody>
      )}
    </View>
  );
}

/** The neutral tile a property row leads with. Section hues stay for identity (H2). */
/** A set row's text said in full under its label, such as the whole note (S3 mock: 14px, 1.4 line height, weight 500). */
export function PropertyDetailText({ children }: { children: React.ReactNode }) {
  return (
    <Text className="font-medium text-foreground" style={{ fontSize: 14, lineHeight: 19.6 }}>
      {children}
    </Text>
  );
}

/** The newest update under a set row: who said it and what, in a tinted bubble, with how many more (S3 mock `.cmt`: 13.5px, 12px corners). */
export function PropertyDetailQuote({ name, text, more }: { name: string; text: string; more: number }) {
  return (
    <View className="self-start rounded-xl bg-muted" style={{ paddingHorizontal: 10, paddingVertical: 7, maxWidth: '100%' }}>
      <Text numberOfLines={3} className="text-foreground" style={{ fontSize: 13.5, lineHeight: 18 }}>
        <Text className="font-bold text-foreground" style={{ fontSize: 13.5 }}>{name}:</Text> {text}
        {more > 0 ? <Text className="text-muted-foreground" style={{ fontSize: 13.5 }}>{`  +${more}`}</Text> : null}
      </Text>
    </View>
  );
}

/** The names under a set row, such as its files, as small outlined chips (S3 mock: 2px border, 13px semibold). */
export function PropertyDetailChips({ items }: { items: { key: string; label: string; Icon?: LucideIcon }[] }) {
  const material = useThemeMaterial();
  const edge = material.pop ? (material.scheme === 'dark' ? VAPOR.lavender : POP_INK) : undefined;
  return (
    <View className="flex-row flex-wrap" style={{ gap: 6 }}>
      {items.map(({ key, label, Icon }) => (
        <View
          key={key}
          className="max-w-full flex-row items-center rounded-full border-border bg-muted"
          style={{ gap: 6, borderWidth: 2, paddingTop: 3, paddingBottom: 3, paddingLeft: 5, paddingRight: 10, ...(edge ? { borderColor: edge } : null) }}
        >
          {Icon && <Icon size={14} className="text-foreground" strokeWidth={2.1} />}
          <Text numberOfLines={1} className="shrink font-semibold text-foreground" style={{ fontSize: 13 }}>
            {label}
          </Text>
        </View>
      ))}
    </View>
  );
}

export function PropertyIcon({ Icon }: { Icon: LucideIcon }) {
  // Under "Not set" the tile drops its fill (S3 mock: 26px, transparent).
  const quiet = React.useContext(RowSlotContext)?.place === 'unset';
  return (
    <View className={cn('items-center justify-center rounded-[9px]', quiet ? 'h-[26px] w-[26px]' : 'h-7 w-7 bg-muted')}>
      <Icon size={15} className="text-muted-foreground" strokeWidth={2.1} />
    </View>
  );
}

/** The lock tile of the "Just me" row, in lilac as picked (HOUP-851 pick page). */
function JustMeTile() {
  const material = useThemeMaterial();
  const swatch = hueSwatch('lilac', material.scheme);
  return (
    <View className="h-7 w-7 items-center justify-center rounded-[9px]" style={{ backgroundColor: swatch.tile }}>
      <Lock size={15} color={swatch.glyph} strokeWidth={2.1} />
    </View>
  );
}

/**
 * The "Just me" switch: a lock tile, the words and a switch in one row. Every
 * item that can be kept to one person uses it (files, contacts, policies).
 * Put it in a PropertyGroup or a ListGroup.
 */
export function JustMeRow({ checked, onChange, disabled }: { checked: boolean; onChange: (next: boolean) => void; disabled?: boolean }) {
  return (
    <PropertyRow
      id="just-me"
      leading={<JustMeTile />}
      label="Just me"
      control={<Switch checked={checked} onChange={onChange} label="Just me" disabled={disabled} />}
    />
  );
}

// ── Editors ─────────────────────────────────────────────────────────────

export interface ChoiceOption<T extends string> {
  value: T;
  label: string;
}

/** Quick choices as chips. Picking fires tick(). */
/** Pop ink for sticker chips (Pop's POP_INK). */
const STICKER_INK = '#161616';

export function ChoiceChips<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
  sticker,
}: {
  options: readonly ChoiceOption<T>[];
  value: T | null;
  onChange: (value: T) => void;
  accessibilityLabel?: string;
  /**
   * Under Pop, draw the chips as stickers (ink edge, hard drop) and fill the
   * picked one with this colour, as a pick page's mock does. Other themes
   * keep the plain chips.
   */
  sticker?: string;
}) {
  const { pop, scheme } = useThemeMaterial();
  // By day only: Pop's night keeps the quiet chips.
  const stick = pop && scheme !== 'dark' && !!sticker;
  return (
    <View className={cn('flex-row flex-wrap', stick ? 'gap-2.5' : 'gap-1.5')} accessibilityRole="radiogroup" accessibilityLabel={accessibilityLabel}>
      {options.map((o) => {
        const on = o.value === value;
        if (stick)
          return (
            <Pressable
              key={o.value || '_none'}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              onPress={() => {
                tick();
                onChange(o.value);
              }}
              hitSlop={{ top: 4, bottom: 4 }}
              className="justify-center px-3"
              // The mock's .chip: 34 high, 12 across, 2.5 ink edge, a 2,2 drop.
              style={[{ height: 34 }, stickerStyle({ fill: on ? sticker : '#FFFFFF', line: 2.5, drop: [2, 2], ink: STICKER_INK }, false)]}
            >
              <Text className="text-caption font-semibold" style={{ color: STICKER_INK }}>
                {o.label}
              </Text>
            </Pressable>
          );
        return (
          <Pressable
            key={o.value || '_none'}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            onPress={() => {
              tick();
              onChange(o.value);
            }}
            hitSlop={{ top: 4, bottom: 4 }}
            className={cn('h-9 justify-center rounded-full border px-3', on ? 'border-primary/45 bg-primary/10' : 'border-border bg-card')}
          >
            <Text className={cn('text-caption font-medium', on ? 'text-primary' : 'text-foreground')}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export interface WeekStripDayLike {
  iso: string;
  letter: string;
  day: number;
  isToday: boolean;
}

/** Seven days to tap, with arrows to step a week (Due editor). */
export function WeekStrip({
  days,
  value,
  month,
  onPick,
  onPrev,
  onNext,
  onMonth,
}: {
  days: WeekStripDayLike[];
  value: string;
  month: string;
  onPick: (iso: string) => void;
  onPrev?: () => void;
  onNext: () => void;
  onMonth?: () => void;
}) {
  return (
    <View className="gap-1.5">
      <View className="flex-row">
        {days.map((d) => {
          const on = d.iso === value;
          return (
            <Pressable
              key={d.iso}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={d.iso}
              onPress={() => {
                tick();
                onPick(d.iso);
              }}
              className={cn(
                'mx-px min-h-11 flex-1 items-center justify-center gap-0.5 rounded-xl',
                on ? 'bg-primary' : d.isToday ? 'border border-border' : ''
              )}
            >
              <Text className={cn('text-[10px] font-semibold', on ? 'text-primary-foreground' : 'text-muted-foreground')}>{d.letter}</Text>
              <Text style={{ fontVariant: ['tabular-nums'] }} className={cn('text-body font-medium', on ? 'text-primary-foreground' : 'text-foreground')}>
                {d.day}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <View className="flex-row items-center gap-1">
        <Text className="flex-1 text-caption text-muted-foreground">{month}</Text>
        {onPrev && (
          <Button variant="ghost" size="sm" onPress={onPrev}>
            Earlier
          </Button>
        )}
        <Button variant="ghost" size="sm" onPress={onNext}>
          Later
        </Button>
        {onMonth && (
          <Button variant="ghost" size="sm" onPress={onMonth}>
            Month
          </Button>
        )}
      </View>
    </View>
  );
}

export interface PersonOption {
  /** '' for Anyone. */
  id: string;
  name: string;
  face: React.ReactNode;
}

/** Faces to tap (Who editor). */
/** The face for "Anyone" in a people picker: a muted circle with a person outline. */
export function AnyoneFace({ size = 34 }: { size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2 }} className="items-center justify-center bg-muted">
      <UserRound size={size * 0.5} className="text-muted-foreground" />
    </View>
  );
}

/** The face for a private ("Just me") item: a lock where a person's face would sit. */
export function JustMeFace({ size = 34 }: { size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2 }} className="items-center justify-center bg-muted">
      <Lock size={size * 0.45} className="text-foreground" />
    </View>
  );
}

/**
 * Faces to tap. With `selected` it picks several people: each face toggles,
 * and the '' option (Anyone or Everyone) is on while nobody is picked.
 */
export function PeoplePicker({
  people,
  value = '',
  selected,
  onChange,
}: {
  people: PersonOption[];
  value?: string;
  selected?: readonly string[];
  onChange: (id: string) => void;
}) {
  const many = selected !== undefined;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-3 py-1" accessibilityRole={many ? undefined : 'radiogroup'}>
      {people.map((p) => {
        const on = many ? (p.id ? selected.includes(p.id) : selected.length === 0) : p.id === value;
        return (
          <Pressable
            key={p.id || '_anyone'}
            accessibilityRole={many ? 'checkbox' : 'radio'}
            accessibilityState={{ checked: on }}
            accessibilityLabel={p.name}
            onPress={() => {
              tick();
              onChange(p.id);
            }}
            className="min-w-12 items-center gap-1"
          >
            <View className={cn('rounded-full border-2', on ? 'border-primary' : 'border-transparent')} style={{ padding: 2 }}>
              {p.face}
            </View>
            <Text numberOfLines={1} className={cn('max-w-16 text-[11px] font-medium', on ? 'text-foreground' : 'text-muted-foreground')}>
              {p.name}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/**
 * The Due editor: quick choices, then a week strip that steps by weeks, and
 * Month for the month grid. Dates are YYYY-MM-DD, '' for no date.
 */
export function DueEditor({
  value,
  onChange,
  allowNone = true,
}: {
  value: string;
  onChange: (value: string) => void;
  allowNone?: boolean;
}) {
  const today = todayISO();
  const [offset, setOffset] = React.useState(() => weekStripOffsetFor(value, today));
  const [monthOpen, setMonthOpen] = React.useState(false);
  const days = weekStrip(today, offset);
  const choices = dueQuickChoices(today).filter((c) => allowNone || c.value);
  const picked = choices.find((c) => c.value === value)?.value ?? null;
  const pick = (next: string) => {
    onChange(next);
    if (next) setOffset(weekStripOffsetFor(next, today));
  };
  return (
    <View className="gap-3">
      <ChoiceChips
        options={choices.map((c) => ({ value: c.value, label: c.label }))}
        value={picked}
        onChange={pick}
        accessibilityLabel="Quick dates"
      />
      <WeekStrip
        days={days}
        value={value}
        month={weekStripMonth(days)}
        onPick={pick}
        onPrev={offset > 0 ? () => setOffset((o) => o - 1) : undefined}
        onNext={() => setOffset((o) => o + 1)}
        onMonth={() => setMonthOpen(true)}
      />
      <MonthDatePicker
        open={monthOpen}
        initialDate={value ? new Date(`${value}T12:00:00`) : new Date()}
        onClose={() => setMonthOpen(false)}
        onSelect={(date) => {
          pick(toISODate(date));
          setMonthOpen(false);
        }}
      />
    </View>
  );
}

/** The Time editor: named times, then the time wheel. '' is any time. */
export function TimeEditor({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const picked = TIME_QUICK_CHOICES.find((c) => c.value === value)?.value ?? null;
  return (
    <View className="gap-3">
      <ChoiceChips
        options={TIME_QUICK_CHOICES.map((c) => ({ value: c.value, label: timeChoiceLabel(c) }))}
        value={picked}
        onChange={onChange}
        accessibilityLabel="Quick times"
      />
      <View className="rounded-xl bg-card py-1">
        <TimePicker value={value || '09:00'} onChange={onChange} />
      </View>
    </View>
  );
}
