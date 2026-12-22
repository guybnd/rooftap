// HOUP-1062: the Filed card on top of Documents (pick page "Redesign adding a
// file", flow A and reach A), the phone twin of apps/web
// components/documents/filed-card.tsx. Each file just added shows its new
// name, the file's own name under it, and its guesses as chips; a tap on a
// chip opens the place that changes it. Undo puts the files back as they came
// in, Looks right closes the card. Suggestions from the read sit under each
// file with one tap to do them. State and rules: core useFiledCard.
import * as React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { documentTypeHue, FILE_ACTION_LABEL, fileActionDoneLine, LIST_ROWS, suggestionAction, suggestionButtonLabel, suggestionLine, type FileActionKind, type FiledChipKind, type FiledEntry, type useFiledCard } from '@homeup/core';
import { Bell, Check, Folder, House, Link2, Receipt, ShoppingCart, Undo2, X, type IconComponent } from '@homeup/ui/src/icons';
import { Button, Card, FieldChip, LeadingTile, Text, memoRow, usePopBlockIconInk } from '@homeup/ui';
import { DOC_TYPE_GLYPH } from './document-row';

const SUGGESTION_GLYPH: Record<string, IconComponent> = { reminder: Bell, link: Link2, cost: Receipt };
const ACTION_GLYPH: Record<FileActionKind, IconComponent> = { cost: Receipt, grocery: ShoppingCart, listing: House, reminder: Bell };

type FiledCardState = ReturnType<typeof useFiledCard>;

/** Draws again only when what it shows changes (ui memoRow), not on every render of Documents. */
export const FiledCard = memoRow(FiledCardView);

function FiledCardView({
  card,
  onChip,
}: {
  card: FiledCardState;
  /** A chip was tapped: open what changes it (the move sheet for the folder, the file's details for the rest). */
  onChip: (docId: string, kind: FiledChipKind) => void;
}) {
  const [all, setAll] = React.useState(false);
  if (!card.open) return null;
  const entries = all ? card.entries : card.entries.slice(0, LIST_ROWS);
  return (
    <Card plain className="gap-0 py-0">
      <View className="flex-row flex-wrap items-center gap-2.5 px-3.5 pb-2.5 pt-3">
        <Text accessibilityRole="header" className="shrink-0 grow font-heading text-[13px] text-foreground">
          {card.title}
        </Text>
        <FieldChip tone="ghost" icon={Undo2} label="Undo" onPress={() => void card.undo()} />
        <FieldChip tone="good" icon={Check} label="Looks right" onPress={card.looksRight} />
      </View>
      {entries.map((entry) => (
        <FiledFileRow key={entry.file.docId} entry={entry} card={card} onChip={onChip} />
      ))}
      {(card.suggestionCount > 1 || entries.length < card.entries.length) && (
        <View className="flex-row items-center justify-end gap-2 border-t border-border px-3.5 py-2.5">
          {entries.length < card.entries.length && (
            <Button size="sm" variant="ghost" onPress={() => setAll(true)}>
              Show {card.entries.length - entries.length} more
            </Button>
          )}
          {card.suggestionCount > 1 && (
            <Button size="sm" variant="secondary" onPress={() => void card.acceptAll()}>
              Accept all {card.suggestionCount}
            </Button>
          )}
        </View>
      )}
    </Card>
  );
}

function FiledFileRow({ entry, card, onChip }: { entry: FiledEntry; card: FiledCardState; onChip: (docId: string, kind: FiledChipKind) => void }) {
  const { row, file } = entry;
  const router = useRouter();
  const xInk = usePopBlockIconInk();
  return (
    <>
      <View className="flex-row items-start gap-3 border-t border-border px-3.5 py-3">
        <LeadingTile hue={documentTypeHue(row.doc_type)} Icon={DOC_TYPE_GLYPH[row.doc_type] ?? DOC_TYPE_GLYPH.other} size="md" />
        <View className="min-w-0 flex-1">
          <Text className="text-body font-medium text-foreground">{row.title || row.filename}</Text>
          <Text className="text-caption text-muted-foreground" numberOfLines={1}>
            {file.reading ? 'Reading' : file.filename}
          </Text>
          <View className="mt-1.5 flex-row flex-wrap gap-1.5">
            {entry.chips.map((chip, i) => (
              <FieldChip
                key={`${chip.kind}-${i}`}
                set={chip.set}
                icon={chip.kind === 'folder' ? Folder : undefined}
                label={chip.set ? chip.label : `+ ${chip.label}`}
                onPress={() => onChip(row.id, chip.kind)}
              />
            ))}
          </View>
        </View>
      </View>
      {entry.suggestions.map((s) => {
        const Icon = SUGGESTION_GLYPH[s.kind] ?? Bell;
        return (
          <View key={s.index} className="flex-row items-center gap-2.5 border-t border-border px-3.5 py-2">
            <View className="h-7 w-7 items-center justify-center rounded-[9px] bg-secondary">
              <Icon size={14} className="text-muted-foreground" />
            </View>
            <Text className="min-w-0 flex-1 text-[13.5px] text-foreground">{suggestionLine(s)}</Text>
            <Button variant="ghost" size="icon-sm" accessibilityLabel="Dismiss" onPress={() => card.dismiss(entry, s)}>
              <X size={16} {...(xInk ? { color: xInk } : { className: 'text-muted-foreground' })} />
            </Button>
            <Button variant="outline" size="sm" className="rounded-full" accessibilityLabel={suggestionButtonLabel(s)} onPress={() => void card.take(entry, s)}>
              {suggestionAction(s)}
            </Button>
          </View>
        );
      })}
      {entry.done.map((d) => {
        const line = fileActionDoneLine(d);
        const Icon = ACTION_GLYPH[d.kind];
        return (
          <View key={`done-${d.kind}`} className="flex-row items-center gap-2.5 border-t border-border px-3.5 py-2">
            <View className="h-7 w-7 items-center justify-center rounded-[9px] bg-secondary">
              <Icon size={14} className="text-muted-foreground" />
            </View>
            <Text className="min-w-0 flex-1 text-[13.5px] text-foreground">{line.label}</Text>
            <Button variant="outline" size="sm" className="rounded-full" onPress={() => router.push(line.href as Href)}>
              Open
            </Button>
          </View>
        );
      })}
      {entry.actions.length > 0 && (
        <View className="flex-row flex-wrap items-center gap-2 border-t border-border px-3.5 py-2.5">
          <Text className="text-caption text-muted-foreground">Also add</Text>
          {entry.actions.map((kind) => (
            <FieldChip
              key={kind}
              tone="ghost"
              icon={ACTION_GLYPH[kind]}
              label={entry.busy === kind ? 'Adding' : FILE_ACTION_LABEL[kind]}
              accessibilityLabel={`Add as ${FILE_ACTION_LABEL[kind]}`}
              disabled={!!entry.busy}
              onPress={() => void card.act(row.id, kind)}
            />
          ))}
          {entry.busy && <ActivityIndicator size="small" />}
        </View>
      )}
    </>
  );
}
