// Folder chrome for the native Documents screen: the folder path that heads
// the screen, folder rows, a name prompt, and the move sheet.
//
// Web asks for a folder name through the themed dialog.prompt; here the name
// prompt is a real sheet (Hearth M4: contextual input arrives as a sheet).
// Folders are rows in their own card under a "Folders" label, and documents
// follow in one card under "Files", the way the web explorer lists them. The move sheet
// lists destinations as rows to tap (Hearth M4). Web twin:
// apps/web/src/components/documents/folder-browser.tsx.

import * as React from 'react';
import {
  ROW_LEAVE_MS,
  useFolderDeleteSheet,
  useFolderMoveSheet,
  type FolderDeleteSheetProps,
  type FolderDestination,
  type FolderMoveSheetProps,
  documentCountLabel,
  folderBreadcrumb,
  folderContentsLabel,
  MOTION_DURATIONS_MS,
  type DocumentFolder,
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
  Folder,
  FolderInput,
  Lock,
  FolderPlus,
  MoreHorizontal,
  Pencil,
  Trash2,
} from '@homeup/ui/src/icons';
import {
  Text,
  Button,
  BottomSheet,
  BottomSheetScrollView,
  HoldFillOverlay,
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
  useHoldFill, GroupLabel, memoRow, withSheetPresence, HeadText, HeadView } from '@homeup/ui';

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
      <FolderPlus size={14} className="text-muted-foreground" />
      <Text className="text-xs font-medium text-muted-foreground">New folder</Text>
    </Button>
  );
}

/** A section label over the folders card or a files card: label + count (Hearth §6 group header). */
export function DocumentsSectionLabel({ label, count, first }: { label: string; count: number; first: boolean }) {
  return (
    <View className={cn('px-1 pb-2', first ? 'pt-4' : 'pt-7')}>
      {/* The app's one group label; under Pop it sits on a marker stroke (Guy's pick, Dec 7). */}
      <GroupLabel count={count}>{label}</GroupLabel>
    </View>
  );
}

// Matches document-row.tsx's hold-to-edit timing (task rows' HOUP-198 value).
const LONG_PRESS_MS = 500;

/**
 * One folder as a row in the folders card, above the files (the web explorer
 * and the narrow web list show folders the same way): a folder glyph on a
 * neutral inset tile (a container is not state or identity, so no hue, H2),
 * the name, one line of what it holds, and a chevron. Tap opens it; hold, or
 * the "more" button as the visible path (M3), opens its actions. The row owns
 * its MoveMotion, drawn with the card slice the screen passes as className,
 * so a folder filed away leaves and one receiving an item swells.
 */
/** A folder row's tile, name and contents line. "My files" wears the same face. */
function FolderRowFace({ Icon, name, contents }: { Icon: typeof Folder; name: string; contents: string }) {
  return (
    <>
      <View className="h-9 w-9 items-center justify-center rounded-xl bg-muted">
        <Icon size={18} className="text-muted-foreground" />
      </View>
      <View className="min-w-0 flex-1 gap-0.5">
        <Text numberOfLines={1} className="font-medium text-foreground">
          {name}
        </Text>
        <Text numberOfLines={1} className="text-caption text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
          {contents}
        </Text>
      </View>
    </>
  );
}

/** Draws again only when what it shows changes (ui memoRow), not on every render of the screen around it. */
export const MyFilesRow = memoRow(MyFilesRowView);

/**
 * HOUP-851: "My files", the first row of the folders card at the top level.
 * It opens a view of your own "Just me" files from every folder. It is not a
 * folder, so it has no menu and nothing can be moved into it.
 */
function MyFilesRowView({
  count,
  onOpen,
  className,
  style,
}: {
  count: number;
  onOpen: () => void;
  className?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const contents = documentCountLabel(count);
  return (
    <View className={className} style={style}>
      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={`My files, only you can see them, ${contents}`}
        className="min-h-[60px] flex-row items-center gap-3 px-3.5 py-2.5 active:bg-accent/30"
      >
        <FolderRowFace Icon={Lock} name="My files" contents={contents} />
        <ChevronRight size={16} className="text-muted-foreground" />
      </Pressable>
    </View>
  );
}

function FolderRowView({
  folder,
  folders,
  documents,
  onOpen,
  onRename,
  onMove,
  onDelete,
  className,
  style,
  leaving = false,
  receiving = false,
}: {
  folder: DocumentFolder;
  folders: DocumentFolder[];
  documents: { folderId?: string | null }[];
  onOpen: () => void;
  onRename: () => void;
  onMove: () => void;
  onDelete: () => void;
  /** This row's slice of the folders card. */
  className?: string;
  /** Pop: this slice's share of the card's drop (usePopGroupFrame). */
  style?: StyleProp<ViewStyle>;
  leaving?: boolean;
  receiving?: boolean;
}) {
  const [menuOpen, setMenuOpen] = React.useState(false);
  const holdFill = useHoldFill(LONG_PRESS_MS);
  const contents = folderContentsLabel(folders, documents, folder.id);

  return (
    <>
      <MoveMotion leaving={leaving} receiving={receiving} className={className} style={style}>
        <Pressable
          onPress={onOpen}
          onLongPress={() => {
            haptics.commit();
            setMenuOpen(true);
          }}
          delayLongPress={LONG_PRESS_MS}
          onPressIn={holdFill.start}
          onPressOut={holdFill.stop}
          accessibilityRole="button"
          accessibilityLabel={`${folder.name}, folder, ${contents}`}
          accessibilityHint="Opens the folder. Hold for folder actions."
          className="min-h-[60px] flex-row items-center gap-3 px-3.5 py-2.5 active:bg-accent/30"
        >
          <HoldFillOverlay progress={holdFill.progress} />
          <FolderRowFace Icon={Folder} name={folder.name} contents={contents} />
          <Pressable
            onPress={() => setMenuOpen(true)}
            hitSlop={4}
            accessibilityLabel={`${folder.name} actions`}
            accessibilityRole="button"
            className="h-9 w-9 items-center justify-center rounded-full"
          >
            <MoreHorizontal size={16} className="text-muted-foreground" />
          </Pressable>
          <ChevronRight size={16} className="-ml-1 text-muted-foreground" />
        </Pressable>
      </MoveMotion>

      <BottomSheet open={menuOpen} onOpenChange={setMenuOpen} className="pb-2">
        {/* E1: the sheet states the item before its verbs. */}
        <View className="flex-row items-center gap-3 border-b border-border px-4 pb-3">
          <View className="h-9 w-9 items-center justify-center rounded-xl bg-muted">
            <Folder size={16} className="text-muted-foreground" />
          </View>
          <View className="min-w-0 flex-1">
            <Text numberOfLines={1} className="text-body font-medium text-foreground">
              {folder.name}
            </Text>
            <Text className="text-caption text-muted-foreground">{contents}</Text>
          </View>
        </View>
        <ListGroup className="mx-1.5 mt-1.5 border-0 bg-transparent">
          <ListItem onPress={() => { setMenuOpen(false); onRename(); }}>
            <ListItemLeading><Pencil size={16} className="text-foreground" /></ListItemLeading>
            <ListItemTitle>Rename</ListItemTitle>
          </ListItem>
          <ListItem onPress={() => { setMenuOpen(false); onMove(); }}>
            <ListItemLeading><FolderInput size={16} className="text-foreground" /></ListItemLeading>
            <ListItemTitle>Move to folder</ListItemTitle>
          </ListItem>
          {/* E4: delete sits alone, last, danger text. */}
          <View className="my-1 h-px bg-border" />
          <ListItem onPress={() => { setMenuOpen(false); onDelete(); }}>
            <ListItemLeading><Trash2 size={16} className="text-destructive" /></ListItemLeading>
            <ListItemTitle className="text-destructive">Delete folder</ListItemTitle>
          </ListItem>
        </ListGroup>
      </BottomSheet>
    </>
  );
}

/** Name prompt for creating and renaming. */
function FolderNameSheetView({
  open,
  onOpenChange,
  title,
  initialValue,
  submitLabel,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  initialValue: string;
  submitLabel: string;
  onSubmit: (name: string) => void;
}) {
  const [value, setValue] = React.useState(initialValue);

  // Reopening for a different folder must not show the previous name.
  React.useEffect(() => {
    if (open) setValue(initialValue);
  }, [open, initialValue]);

  const submit = () => {
    const trimmed = value.trim();
    if (!trimmed) return;
    onSubmit(trimmed);
    onOpenChange(false);
  };

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange}>
      <View className="gap-3 px-4 pb-6">
        <Text className="px-1 text-micro-label uppercase text-muted-foreground">{title}</Text>
        <Input
          value={value}
          onChangeText={setValue}
          placeholder="Folder name"
          autoFocus
          returnKeyType="done"
          onSubmitEditing={submit}
        />
        <Button onPress={submit} disabled={value.trim() === ''}>
          <Text>{submitLabel}</Text>
        </Button>
      </View>
    </BottomSheet>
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
  const { name, depth, path, root, current } = row;
  const Icon = root ? Files : Folder;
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
        {/* Neutral, like the folder rows: the row is the control and the
            check marks where it is now (H2). */}
        <View className="h-8 w-8 items-center justify-center rounded-xl bg-muted">
          <Icon size={16} className="text-muted-foreground" />
        </View>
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
  className,
  style,
  children,
}: {
  leaving: boolean;
  receiving: boolean;
  /** The row's card-frame classes: the whole slice of the card moves, border included. */
  className?: string;
  /** Static style under the motion (a folder tile's card shadow). */
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const opacity = useSharedValue(1);
  const scale = useSharedValue(1);
  const lift = useSharedValue(0);
  const wash = useSharedValue(0);

  React.useEffect(() => {
    const exit = { duration: ROW_LEAVE_MS, easing: Easing.in(Easing.quad) };
    if (leaving) {
      opacity.value = withTiming(0, exit);
      scale.value = withTiming(0.92, exit);
      lift.value = withTiming(-16, exit);
    } else {
      // FlashList recycles cells, so a cell that last played an exit must
      // come back whole for whatever row it shows next.
      opacity.value = 1;
      scale.value = 1;
      lift.value = 0;
    }
  }, [leaving, opacity, scale, lift]);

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

  const rowStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: lift.value }, { scale: scale.value }],
  }));
  const washStyle = useAnimatedStyle(() => ({ opacity: wash.value }));

  return (
    <Animated.View style={[style, rowStyle]} className={cn('overflow-hidden', className)}>
      {/* Behind the row's content and above the frame's fill, so the wash
          tints the row without veiling its text. */}
      <Animated.View pointerEvents="none" style={washStyle} className="absolute inset-0 bg-accent/60" />
      {children}
    </Animated.View>
  );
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

/** Draws again only when its own folder changes (ui memoRow), not on every render of the list around it. */
export const FolderRow = memoRow(FolderRowView);

/** Mounts only while open (ui withSheetPresence), so a closed sheet costs its screen nothing (HOUP-968). */
export const FolderNameSheet = withSheetPresence(FolderNameSheetView);

/** Mounts only while open (ui withSheetPresence), so a closed sheet costs its screen nothing (HOUP-968). */
export const FolderMoveSheet = withSheetPresence(FolderMoveSheetView);

/** Mounts only while open (ui withSheetPresence), so a closed sheet costs its screen nothing (HOUP-968). */
export const FolderDeleteSheet = withSheetPresence(FolderDeleteSheetView);
