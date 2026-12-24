// The two Tidy sheets of Documents (Guy's picks of Dec 23 2026), the phone
// twins of apps/web components/documents/tidy-sheets.tsx. What they show and
// do is core's use-tidy.ts.
//   TidyListSheet (tidy B, HOUP-1133): what a run changed, with an Undo each.
//   TidyFileSheet (one A and his note "allow editing inline", HOUP-1134): one
//   file, every line it would change, each open to a change by hand.
import * as React from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import { useIsFocused } from 'expo-router';
import { documentTypeHue, tidiedWords, useTidyFile, type TidiedFile, type TidyChoice, type TidyField, type TidyFile, type TidyFileLine, type TidyFileOptions, type TidyList, TIDY_PAPER_LOOK } from '@homeup/core';
import { Check, FolderPlus, Pencil, Sparkles, Undo2 } from '@homeup/ui/src/icons';
import {
  AskLine,
  BottomSheet,
  BottomSheetScrollView,
  Button,
  DatePicker,
  FolderGlyph,
  haptics,
  Input,
  LeadingTile,
  ListGroup,
  ListItem,
  ListItemContent,
  ListItemLeading,
  ListItemMeta,
  ListItemTitle,
  ListItemTrailing,
  PickChip,
  Sticker,
  TagInput,
  Text,
  cn,
  usePopRowRule,
  withSheetPresence,
} from '@homeup/ui';
import { DOC_TYPE_GLYPH } from './doc-type-glyph';

function TidiedRow({ file, onUndo }: { file: TidiedFile; onUndo: () => void }) {
  return (
    <ListItem className="items-center px-0">
      <ListItemLeading>
        <LeadingTile hue={documentTypeHue(file.docType)} Icon={DOC_TYPE_GLYPH[file.docType] ?? DOC_TYPE_GLYPH.other} size="md" />
      </ListItemLeading>
      <ListItemContent className={file.undone ? 'opacity-50' : undefined}>
        <ListItemTitle numberOfLines={1}>{file.title}</ListItemTitle>
        <ListItemMeta>
          <Text numberOfLines={1} className="text-caption text-muted-foreground">
            {tidiedWords(file)}
          </Text>
        </ListItemMeta>
      </ListItemContent>
      <ListItemTrailing>
        <Button variant="outline" size="sm" disabled={file.undone} accessibilityLabel={`Undo ${file.title}`} onPress={onUndo}>
          {file.undone ? 'Undone' : 'Undo'}
        </Button>
      </ListItemTrailing>
    </ListItem>
  );
}

function TidyListSheetView({ open, list }: { open: boolean; list: TidyList }) {
  const rule = usePopRowRule();
  return (
    <BottomSheet open={open} onOpenChange={(next) => !next && list.close()} className="max-h-[85%]">
      <View className="shrink px-4 pb-6">
        <Text accessibilityRole="header" className="pb-2 font-heading text-lg text-foreground">
          {list.title}
        </Text>
        <BottomSheetScrollView className="shrink">
          <ListGroup bordered={false} className="border-t border-border" style={rule}>
            {list.files.map((file) => (
              <TidiedRow
                key={file.docId}
                file={file}
                onUndo={() => {
                  haptics.select();
                  list.undo(file.docId);
                }}
              />
            ))}
          </ListGroup>
        </BottomSheetScrollView>
        <View className="flex-row" style={{ gap: 10, marginTop: 12 }}>
          {list.waiting > 0 && (
            <Button variant="outline" className="h-[42px] flex-1" onPress={list.more}>
              Tidy {list.waiting} more
            </Button>
          )}
          <Button className="h-[42px] flex-1" onPress={list.close}>
            Good
          </Button>
        </View>
      </View>
    </BottomSheet>
  );
}
const TidyListPresence = withSheetPresence(TidyListSheetView);
/**
 * Mounts only while open, so it costs Documents nothing. A run goes on behind
 * another tab; its list waits until Documents is back on the screen. It reads
 * that itself, so a tab switch does not draw the page again.
 */
export function TidyListSheet({ list }: { list: TidyList }) {
  const here = useIsFocused();
  return <TidyListPresence open={list.open && here} list={list} />;
}

/** The file over its lines, so they can be checked against it: a photo as it is, anything else as a sheet of paper that says what is known of it. */
function FilePicture({ tidy: { paper, picture } }: { tidy: TidyFile }) {
  const photo = picture && picture.url !== null;
  return (
    <Sticker
      fill={TIDY_PAPER_LOOK.fill}
      drop="l"
      tone="glow"
      line={2.5}
      shape={8}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[{ width: 172, alignSelf: 'center', marginTop: 4, marginBottom: 14, transform: [{ rotate: '-1.5deg' }] }, photo ? { height: 124 } : { paddingHorizontal: 14, paddingVertical: 10 }]}
    >
      {photo ? (
        picture.url ? <Image source={{ uri: picture.url }} style={{ width: '100%', height: '100%', borderRadius: 5.5 }} contentFit="cover" contentPosition="top" /> : null
      ) : (
        <>
          <Text className="text-center font-mono text-xs font-bold uppercase" style={{ color: TIDY_PAPER_LOOK.ink }}>
            {paper?.heading}
          </Text>
          {paper?.rows.map((r) => (
            <View key={r.label} className="flex-row justify-between" style={{ gap: 8 }}>
              {r.label ? (
                <Text className="font-mono" style={PAPER_LINE}>
                  {r.label}
                </Text>
              ) : null}
              <Text numberOfLines={1} className={cn('shrink font-mono', !r.label && 'flex-1 text-center')} style={PAPER_LINE}>
                {r.value}
              </Text>
            </View>
          ))}
        </>
      )}
    </Sticker>
  );
}
const PAPER_LINE = { fontSize: 10.5, lineHeight: 15.75, color: TIDY_PAPER_LOOK.ink };

/** One line: its name, what it would be and what it was. A tap on the words opens them for a change; the switch goes back to what the file holds, and to the change again. */
function Line({ line: { field, label, value, was, switch: way }, tidy, tagSuggestions }: { line: TidyFileLine; tidy: TidyFile; tagSuggestions: string[] }) {
  const rule = usePopRowRule();
  const open = tidy.editing === field;
  const toggle = () => tidy.edit(open ? null : field);
  return (
    <View className="min-h-11 flex-row items-center border-t border-border" style={[{ gap: 10, paddingVertical: 5 }, rule]}>
      <Text className="text-sm text-muted-foreground" style={{ width: 62 }}>
        {label}
      </Text>
      {open ? (
        <View className="min-w-0 flex-1 py-0.5">
          <Editor field={field} tidy={tidy} tagSuggestions={tagSuggestions} />
        </View>
      ) : (
        <Pressable onPress={toggle} accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} accessibilityHint="Opens it for a change" className="min-w-0 flex-1 self-stretch justify-center">
          <Text className="text-sm font-semibold text-foreground">{value}</Text>
          {was ? (
            <Text numberOfLines={1} className="text-xs text-muted-foreground">
              was {was}
            </Text>
          ) : null}
        </Pressable>
      )}
      <Pressable onPress={toggle} hitSlop={7} accessibilityRole="button" accessibilityLabel={open ? 'Done' : `Edit ${label.toLowerCase()}`} className="h-[30px] w-[30px] items-center justify-center">
        {open ? <Check size={16} className="text-foreground" /> : <Pencil size={16} className="text-muted-foreground" />}
      </Pressable>
      {way && !open ? (
        <Pressable
          onPress={() => {
            haptics.select();
            tidy.switchLine(field);
          }}
          hitSlop={7}
          accessibilityRole="button"
          accessibilityLabel={way === 'back' ? `Keep ${label.toLowerCase()} as it was` : `Change ${label.toLowerCase()} again`}
          className="h-[30px] w-[30px] items-center justify-center"
        >
          {way === 'back' ? <Undo2 size={16} className="text-muted-foreground" /> : <Sparkles size={16} className="text-muted-foreground" />}
        </Pressable>
      ) : (
        <View style={{ width: 30 }} />
      )}
    </View>
  );
}

function Choices({ choices, label, children }: { choices: TidyChoice[]; label: string; children?: React.ReactNode }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} className="flex-row flex-wrap" style={{ columnGap: 6, rowGap: 8 }}>
      {choices.map((c) => (
        <PickChip key={c.key} role="radio" on={c.on} label={c.label} glyph={c.icon ? (ink) => <FolderGlyph icon={c.icon!} size={14} color={ink} /> : undefined} onPress={c.pick} />
      ))}
      {children}
    </View>
  );
}

function Editor({ field, tidy, tagSuggestions }: { field: TidyField; tidy: TidyFile; tagSuggestions: string[] }) {
  const draft = tidy.draft!;
  const done = () => tidy.edit(null);
  if (field === 'title') return <Input value={draft.title} onChangeText={(title) => tidy.set('title', title)} accessibilityLabel="Name" autoFocus selectTextOnFocus returnKeyType="done" onSubmitEditing={done} />;
  if (field === 'docType') return <Choices choices={tidy.typeChoices} label="Type" />;
  if (field === 'folder') {
    const { choices, more } = tidy.folderChoices;
    return (
      <Choices choices={choices} label="Folder">
        {more > 0 && <PickChip Icon={FolderPlus} on={false} label={`Show all ${more}`} onPress={tidy.showAllFolders} />}
      </Choices>
    );
  }
  if (field === 'tags') return <TagInput tags={draft.tags} onChange={(tags) => tidy.set('tags', tags)} suggestions={tagSuggestions} placeholder="Add a tag" />;
  return <DatePicker value={draft.expiryDate ?? ''} onChange={(date) => tidy.set('expiryDate', date || null)} />;
}

type TidyFileSheetProps = TidyFileOptions & { open: boolean; tagSuggestions: string[] };

function TidyFileSheetView({ open, tagSuggestions, ...options }: TidyFileSheetProps) {
  const tidy = useTidyFile(options);
  const { file, draft } = tidy;
  if (!file) return null;
  return (
    <BottomSheet open={open} onOpenChange={(next) => !next && tidy.close()} className="max-h-[90%]">
      <View className="shrink px-4 pb-6">
        <BottomSheetScrollView className="shrink" keyboardShouldPersistTaps="handled">
          <FilePicture tidy={tidy} />
          {draft ? (
            tidy.lines.map((line) => <Line key={line.field} line={line} tidy={tidy} tagSuggestions={tagSuggestions} />)
          ) : (
            <View accessibilityLiveRegion="polite" className="flex-row items-center justify-center gap-2.5" style={{ minHeight: 220 }}>
              <ActivityIndicator size="small" />
              <Text className="text-sm text-muted-foreground">Reading {file.title || file.filename}</Text>
            </View>
          )}
        </BottomSheetScrollView>
        {draft && tidy.failed && (
          <View className="flex-row items-center justify-between gap-2 pt-2">
            <Text className="min-w-0 flex-1 text-caption text-destructive">Couldn't read this file. You can still change it here.</Text>
            <Button variant="ghost" size="sm" onPress={tidy.again}>
              Try again
            </Button>
          </View>
        )}
        <AskLine className="mt-2.5" placeholder="Or tell it, like call it Mazda rego" busy={tidy.reading} onAsk={tidy.tell} />
        <View className="flex-row" style={{ gap: 10, marginTop: 12 }}>
          <Button variant="outline" className="h-[42px] flex-1" onPress={tidy.close}>
            Keep as it was
          </Button>
          <Button className="h-[42px] flex-1" disabled={!tidy.canSave} onPress={tidy.save}>
            Save
          </Button>
        </View>
      </View>
    </BottomSheet>
  );
}
/** Mounts only while open, so it costs Documents nothing. */
export const TidyFileSheet = withSheetPresence(TidyFileSheetView);
