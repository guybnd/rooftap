// Folder chrome for the native Documents screen: the folder path that heads
// the screen, the folder cards and the move sheet. Folders are cards, two
// across, under a "Folders" label (HOUP-1128), and documents follow in one
// card under "Files". The sheet that names a folder and gives it its picture
// and colour is FolderLookSheet in @homeup/ui. The move sheet lists destinations as rows to tap (Hearth M4). Web twin:
// apps/web/src/components/documents/folder-browser.tsx.

import * as React from 'react';
import {
  ROW_LEAVE_MS,
  useFolderDeleteSheet,
  useFolderMoveSheet,
  type FolderDeleteSheetProps,
  type FolderDestination,
  type FolderMoveSheetProps,
  folderBreadcrumb,
  folderKey,
  MOTION_DURATIONS_MS,
  MY_FILES_VIEW,
  type DocumentFolder,
  type FolderCardFacts,
  documentName,
  documentTypeHue,
  PINS_ACROSS,
  type UnifiedDocument,
} from '@homeup/core';
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Files,
  FileText,
  FolderPlus,
} from '@homeup/ui/src/icons';
import {
  Text,
  Button,
  FolderCard,
  FolderPicture,
  FOLDER_CARD_GAP,
  PIN_GAP,
  PinTile,
  BottomSheet,
  BottomSheetScrollView,
  Input,
  ListGroup,
  ListItem,
  ListItemLeading,
  ListItemContent,
  ListItemTitle,
  ListItemMeta,
  ListItemTrailing,
  Switch,
  cn,
  haptics,
  memoRow,
  GroupLabel,
  withSheetPresence,
  HeadText,
  HeadView,
  folderRowOpacity,
  useFolderRowStyle,
  useRedrawOnScreen,
} from '@homeup/ui';
import { DOC_TYPE_GLYPH } from './doc-type-glyph';
import { ClosingGap } from '@/components/list-reflow';

/**
 * The screen's head label (Hearth §11 section screen head): "Documents" at
 * the top level, and the path to the open folder inside one, as micro labels
 * ("‹ Documents › Home"). Every crumb but the last climbs back up; the chevron
 * in front says the first one is a way back. Hidden paths never lie: the
 * screen shows plain "Documents" while a search spans the whole tree.
 */
export function FolderPath({
  folders,
  folderId,
  onNavigate,
}: {
  folders: DocumentFolder[];
  folderId: string | null;
  onNavigate: (id: string | null) => void;
}) {
  const path = folderBreadcrumb(folders, folderId);
  // Sentence case, not uppercase eyebrows (Guy, 2026-10-25).
  const label = 'text-caption font-medium';

  if (path.length === 0) {
    return (
      <HeadText part="fade" accessibilityRole="header" className={cn(label, 'text-muted-foreground')}>
        Documents
      </HeadText>
    );
  }

  return (
    <HeadView part="fade" className="min-w-0 flex-1 flex-row flex-wrap items-center gap-x-1 gap-y-1" accessibilityLabel="Folder path">
      <Pressable
        onPress={() => onNavigate(null)}
        // The crumbs are small labels to the eye; the slop takes each to 44px (M2).
        hitSlop={{ top: 15, bottom: 15, left: 8, right: 4 }}
        accessibilityRole="button"
        accessibilityLabel="Back to all documents"
        className="-ml-1 flex-row items-center gap-0.5"
      >
        <ChevronLeft size={14} className="text-muted-foreground" />
        <Text className={cn(label, 'text-muted-foreground')}>Documents</Text>
      </Pressable>
      {path.map((f, i) => {
        const last = i === path.length - 1;
        return (
          <View key={f.id} className="min-w-0 shrink flex-row items-center gap-1">
            <ChevronRight size={11} className="text-muted-foreground/60" />
            <Pressable
              onPress={last ? undefined : () => onNavigate(f.id)}
              disabled={last}
              hitSlop={{ top: 15, bottom: 15, left: 4, right: 4 }}
              accessibilityRole={last ? 'header' : 'button'}
              className="min-w-0 shrink"
            >
              <Text numberOfLines={1} className={cn(label, last ? 'text-foreground' : 'text-muted-foreground')}>
                {f.name}
              </Text>
            </Pressable>
          </View>
        );
      })}
    </HeadView>
  );
}

export function NewFolderButton({ onPress }: { onPress: () => void }) {
  return (
    <Button variant="outline" size="sm" hitSlop={4} onPress={onPress} accessibilityLabel="New folder">
      <FolderPlus size={14} className="text-foreground" />
      <Text className="text-xs font-medium text-foreground">New folder</Text>
    </Button>
  );
}

/** A section label over the folders card or a files card: label + count (Hearth §6 group header). */
export function DocumentsSectionLabel({ label, count, first, children }: { label: string; count: number; first: boolean; /** What sits on its right: the Tidy chip. */ children?: React.ReactNode }) {
  return (
    <View className={cn('px-1 pb-2', first ? 'pt-4' : 'pt-7', !!children && 'flex-row items-center justify-between')}>
      {/* The app's one group label; under Pop it sits on a marker stroke (Guy's pick, Dec 7). */}
      <GroupLabel count={count}>{label}</GroupLabel>
      {children}
    </View>
  );
}

/**
 * Two folder cards side by side (HOUP-1128). The last one of an odd set keeps
 * its half. A card opens on a tap and shows what is inside while it is held
 * (HOUP-1135). Its menu is on an open folder's header.
 */
export function FolderCardPair({
  pair,
  leavingKey,
  receivingId,
  onOpen,
  onMenu,
}: {
  pair: readonly FolderCardFacts[];
  /** The `folderKey` of a folder on its way into another one. */
  leavingKey: string | null;
  /** The folder a file was just put in. */
  receivingId: string | null;
  onOpen: (id: string) => void;
  /** For a screen reader; a finger's hold looks inside (FolderDragArea). */
  onMenu: (id: string) => void;
}) {
  return (
    <View className="flex-row" style={{ gap: FOLDER_CARD_GAP, marginBottom: FOLDER_CARD_GAP }}>
      {pair.map(({ id, label, ...card }) => (
        <MoveMotion key={id} wash={false} fileId={folderKey(id)} leaving={leavingKey === folderKey(id)} receiving={receivingId === id} className="flex-1 overflow-visible">
          <FolderCard
            {...card}
            id={id}
            accessibilityLabel={label}
            accessibilityHint={id === MY_FILES_VIEW ? undefined : 'Opens the folder. Hold for folder actions.'}
            onPress={() => onOpen(id)}
            // "My files" is a view, not a folder: nothing to rename, move or delete (HOUP-851).
            onLongPress={id === MY_FILES_VIEW ? undefined : () => onMenu(id)}
          />
        </MoveMotion>
      ))}
      {pair.length === 1 && <View className="flex-1" />}
    </View>
  );
}

/** Pinned files side by side (HOUP-1138). A short last row keeps its thirds. */
export const PinnedRow = memoRow(PinnedRowView);

function PinnedRowView({ files, ticked, onOpen, onMenu }: { files: readonly UnifiedDocument[]; /** Select mode's ticked files; null outside it. */ ticked: ReadonlySet<string> | null; onOpen: (doc: UnifiedDocument) => void; /** For a screen reader; a finger's hold is the list's (FolderDragArea). */ onMenu: (doc: UnifiedDocument) => void }) {
  return (
    <View className="flex-row" style={{ gap: PIN_GAP, marginBottom: PIN_GAP }}>
      {files.map((doc) => (
        <PinTile
          key={doc.key}
          name={documentName(doc)}
          hue={documentTypeHue(doc.docType)}
          Icon={ticked?.has(doc.key) ? Check : (DOC_TYPE_GLYPH[doc.docType] ?? FileText)}
          onPress={() => onOpen(doc)}
          onLongPress={() => onMenu(doc)}
        />
      ))}
      {files.length < PINS_ACROSS && <View style={{ flex: PINS_ACROSS - files.length, marginLeft: (PINS_ACROSS - files.length - 1) * PIN_GAP }} />}
    </View>
  );
}

/** Under the first cards of a set: the rest, one tap away. */
export function ShowAllCards({ total, what, onPress }: { total: number; what: string; onPress: () => void }) {
  return (
    <Button variant="outline" size="sm" className="self-center" hitSlop={6} onPress={onPress} accessibilityLabel={`Show all ${total} ${what}`}>
      <Text>Show all {total}</Text>
    </Button>
  );
}

/**
 * Where to file a document or folder, in one step: the destinations are the
 * sheet's own rows, indented as a tree, so a tap moves it. The current
 * location carries a check, and "New folder" names one inline and files the
 * item straight into it, so filing never needs a second sheet (Hearth M4).
 */
function FolderMoveSheetView(props: FolderMoveSheetProps) {
  const { open, onOpenChange, title, itemName } = props;
  const sheet = useFolderMoveSheet(props);

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} className="pb-2">
      <View className="gap-0.5 px-3.5 pb-2 pt-1">
        <Text className="text-micro-label uppercase text-muted-foreground">{title}</Text>
        {itemName ? (
          <Text className="text-body text-foreground" numberOfLines={1}>
            {itemName}
          </Text>
        ) : null}
      </View>

      {sheet.searchable && (
        <View className="px-3.5 pb-2">
          <Input value={sheet.query} onChangeText={sheet.setQuery} placeholder="Search folders" returnKeyType="search" />
        </View>
      )}

      <BottomSheetScrollView style={{ maxHeight: 420 }} keyboardShouldPersistTaps="handled">
        <ListGroup className="mx-1.5 mb-1.5 border-0 bg-transparent">
          {sheet.rows.map((row) => (
            <DestinationRow key={row.id ?? 'root'} row={row} onPress={() => sheet.pick(row.id)} />
          ))}
          {sheet.rows.length === 0 && (
            <Text className="px-3 py-4 text-caption text-muted-foreground">No matching folder</Text>
          )}
        </ListGroup>
      </BottomSheetScrollView>

      <View className="mx-3.5 my-1 h-px bg-border" />
      {sheet.naming ? (
        <View className="flex-row items-center gap-2 px-3.5 pb-2 pt-1">
          <View className="flex-1">
            <Input
              value={sheet.name}
              onChangeText={sheet.setName}
              placeholder="Folder name"
              autoFocus
              returnKeyType="done"
              onSubmitEditing={sheet.create}
            />
          </View>
          <Button onPress={sheet.create} disabled={!sheet.canCreate}>
            <Text>Create and move</Text>
          </Button>
        </View>
      ) : (
        <ListItem onPress={() => sheet.startNaming()} className="mx-1.5" accessibilityRole="button">
          <ListItemLeading>
            <View className="h-7 w-7 items-center justify-center rounded-lg">
              <FolderPlus size={16} className="text-primary" />
            </View>
          </ListItemLeading>
          <ListItemContent>
            <ListItemTitle className="text-primary">New folder</ListItemTitle>
          </ListItemContent>
        </ListItem>
      )}
    </BottomSheet>
  );
}

function DestinationRow({ row, onPress }: { row: FolderDestination; onPress: () => void }) {
  const { name, depth, path, current, face } = row;
  return (
    <ListItem
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: current }}
      accessibilityLabel={current ? `${name}, current location` : name}
      // Indent carries the tree; capped so a deep branch keeps its names.
      style={{ paddingLeft: 12 + Math.min(depth, 4) * 20 }}
    >
      <ListItemLeading>
        {face ? (
          <FolderPicture {...face} size={32} />
        ) : (
          <View className="h-8 w-8 items-center justify-center rounded-xl bg-muted">
            <Files size={16} className="text-muted-foreground" />
          </View>
        )}
      </ListItemLeading>
      <ListItemContent>
        <ListItemTitle>{name}</ListItemTitle>
        {path ? (
          <ListItemMeta>
            <Text className="text-caption text-muted-foreground">{path}</Text>
          </ListItemMeta>
        ) : null}
      </ListItemContent>
      {current && (
        <ListItemTrailing>
          <Check size={16} className="text-primary" />
        </ListItemTrailing>
      )}
    </ListItem>
  );
}

/**
 * The "filed into a folder" choreography around one list row or folder tile.
 * A row that is leaving shrinks, lifts toward the folders at the top of the
 * list and fades at settle with an ease-in (exits leave quicker than they
 * arrive); the receiving folder tile swells briefly and flashes a neutral wash, so the eye
 * lands where the item went. Transform and opacity only, per Hearth MO, and
 * Reanimated's default ReduceMotion.System makes it instant under reduced
 * motion. The caller owns the timing of the actual data change.
 */
export function MoveMotion({
  leaving,
  receiving,
  fileId,
  wash: washes = true,
  className,
  style,
  children,
}: {
  leaving: boolean;
  receiving: boolean;
  /** The list's key of a file's row or a folder's card: it also trembles, pales and hides as it is held and carried (ui folder drag). */
  fileId?: string;
  /** A neutral wash behind the row as it receives; a card with its own fill has none. */
  wash?: boolean;
  /** Classes for the box that moves. A list row's card stays still around it, so its frame goes on the ListSlice. */
  className?: string;
  /** Static style under the motion (a folder tile's card shadow). */
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const carried = useFolderRowStyle(fileId);
  const shows = folderRowOpacity(carried);
  const opacity = useSharedValue(shows);
  const scale = useSharedValue(1);
  const lift = useSharedValue(0);
  const wash = useSharedValue(0);
  const { drawn, onScreen } = useRedrawOnScreen();

  React.useEffect(() => {
    const exit = { duration: ROW_LEAVE_MS, easing: Easing.in(Easing.quad) };
    if (leaving) {
      opacity.value = withTiming(0, exit);
      scale.value = withTiming(0.92, exit);
      lift.value = withTiming(-16, exit);
    } else {
      // FlashList recycles cells, so a cell that last played an exit must
      // come back whole for whatever row it shows next.
      opacity.value = shows;
      scale.value = 1;
      lift.value = 0;
    }
    // Each later change sets these as React draws the row, so the row's style
    // is sent once more after that. A cleanup, so a row's first draw costs nothing.
    return () => onScreen();
    // onScreen only ticks a shared value, so it is not a reason to run again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaving, shows, opacity, scale, lift]);

  React.useEffect(() => {
    if (!receiving) return;
    const swiftOut = Easing.bezier(0.16, 1, 0.3, 1);
    scale.value = withSequence(
      withTiming(1.03, { duration: MOTION_DURATIONS_MS.fast, easing: swiftOut }),
      withTiming(1, { duration: MOTION_DURATIONS_MS.base, easing: swiftOut })
    );
    wash.value = withSequence(
      withTiming(1, { duration: MOTION_DURATIONS_MS.fast }),
      withDelay(MOTION_DURATIONS_MS.slow, withTiming(0, { duration: MOTION_DURATIONS_MS.exit }))
    );
  }, [receiving, scale, wash]);

  const rowStyle = useAnimatedStyle(() => {
    // Always true. Reading "drawn" makes a redraw send the row as it is now.
    const show = drawn.value >= 0 ? opacity.value : 1;
    return { opacity: show, transform: [{ translateY: lift.value }, { scale: scale.value }] };
  });
  const washStyle = useAnimatedStyle(() => ({ opacity: wash.value }));

  return (
    <Animated.View style={[style, rowStyle, carried]} className={cn('overflow-hidden', className)}>
      {/* Behind the row's content and above the frame's fill, so the wash
          tints the row without veiling its text. */}
      {washes && <Animated.View pointerEvents="none" style={washStyle} className="absolute inset-0 bg-accent/60" />}
      {children}
    </Animated.View>
  );
}

/** A file's row that left the list: the gap closes over it. It starts as pale as it was when it left. Give it `key={item.id}`. */
export function ClosingFileGap({ fileId, exited, ...box }: { fileId: string; /** The row that has just played its own exit (`leavingKey`). */ exited: React.RefObject<string | null> } & Omit<React.ComponentProps<typeof ClosingGap>, 'opacity'>) {
  const shows = folderRowOpacity(useFolderRowStyle(fileId));
  // Kept: its file may land before the gap is closed.
  const [opacity] = React.useState(() => (exited.current === fileId ? 0 : shows));
  return <ClosingGap {...box} opacity={opacity} />;
}

/**
 * Deleting a folder (M4): what happens to the documents inside is an explicit
 * choice. Left off, they go back to All documents; switched on, they are
 * deleted with the folder, and that path asks once more before anything goes.
 */
function FolderDeleteSheetView(props: FolderDeleteSheetProps) {
  const { open, onOpenChange, folderName, documentCount } = props;
  const sheet = useFolderDeleteSheet(props);

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange}>
      <View className="gap-3 px-4 pb-6">
        <View className="gap-0.5 px-1">
          <Text className="text-micro-label uppercase text-muted-foreground">Delete folder</Text>
          <Text className="text-body text-foreground" numberOfLines={1}>
            {folderName}
          </Text>
        </View>
        {documentCount > 0 ? (
          <Pressable
            onPress={() => {
              haptics.select();
              sheet.setWithDocuments((v) => !v);
            }}
            accessibilityRole="switch"
            accessibilityState={{ checked: sheet.withDocuments }}
            className="min-h-11 flex-row items-center gap-3 rounded-xl bg-muted/40 px-3 py-2.5"
          >
            <View className="flex-1 gap-0.5">
              <Text className="text-body text-foreground">{sheet.switchLabel}</Text>
              <Text className="text-caption text-muted-foreground">
                {sheet.switchNote}
              </Text>
            </View>
            <Switch checked={sheet.withDocuments} onChange={sheet.setWithDocuments} label={sheet.switchLabel} />
          </Pressable>
        ) : (
          <Text className="px-1 text-caption text-muted-foreground">This folder has no documents in it.</Text>
        )}
        {/* E4: destructive is danger text, never a fill. */}
        <Button variant="outline" onPress={() => void sheet.submit()} textClassName="text-destructive">
          {sheet.submitLabel}
        </Button>
      </View>
    </BottomSheet>
  );
}

/** Mounts only while open (ui withSheetPresence), so a closed sheet costs its screen nothing (HOUP-968). */
export const FolderMoveSheet = withSheetPresence(FolderMoveSheetView);

/** Mounts only while open (ui withSheetPresence), so a closed sheet costs its screen nothing (HOUP-968). */
export const FolderDeleteSheet = withSheetPresence(FolderDeleteSheetView);
