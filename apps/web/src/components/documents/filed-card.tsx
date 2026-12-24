"use client";

// HOUP-1055: the Filed card on top of Documents (pick page "Redesign adding a
// file", flow A and reach A). Each file just added shows its new name, the
// file's own name under it, and its guesses as chips; a tap on a chip opens
// the place that changes it. Undo puts the files back as they came in, Looks
// right closes the card. Suggestions from the read sit under each file with
// one tap to do them. State and rules: core useFiledCard (filed-card.ts).
// Phone twin: HOUP-1057.

import { useEffect, useRef } from "react";
import Link from "next/link";
import { documentTypeHue, FILE_ACTION_LABEL, fileActionDoneLine, suggestionAction, suggestionButtonLabel, suggestionLine, toldLine, type FileActionKind, type FiledChipKind, type FiledEntry } from "@homeup/core";
import type { useFiledCard } from "@homeup/core";
import { FieldChip } from "@/components/ui/field-chip";
import { AskLine } from "@/components/ui/ask-line";
import { Bell, Check, Folder, House, Link2, Receipt, ShoppingCart, Sparkles, Undo2, X, type IconComponent } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { LeadingTile } from "@/components/ui/leading-tile";
import { ListItem, ListItemContent, ListItemLeading, ListItemMeta, ListItemTitle } from "@/components/ui/list-item";
import { DOC_TYPE_GLYPH } from "@/components/documents/doc-type-glyph";

const SUGGESTION_GLYPH: Record<string, IconComponent> = { reminder: Bell, link: Link2, cost: Receipt };
const ACTION_GLYPH: Record<FileActionKind, IconComponent> = { cost: Receipt, grocery: ShoppingCart, listing: House, reminder: Bell };
/** The glyph of a change Rooftap made, by its module. */
const CHANGE_GLYPH: Record<string, IconComponent> = { documents: Link2, costs: Receipt, household: Bell };

export function FiledCard({
  card,
  onChip,
}: {
  card: ReturnType<typeof useFiledCard>;
  /** A chip was tapped: open what changes it (the move sheet for the folder, the file's details for the rest). */
  onChip: (docId: string, kind: FiledChipKind) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { openedAt } = card;
  useEffect(() => {
    if (openedAt) ref.current?.scrollIntoView({ block: "nearest" });
  }, [openedAt]);
  if (!card.open) return null;
  return (
    <Card ref={ref} aria-label={card.title} role="region" className="mb-4 gap-0 overflow-hidden py-0">
      <header className="flex flex-wrap items-center gap-2.5 px-3.5 pb-2.5 pt-3">
        <h2 className="flex-1 whitespace-nowrap font-heading text-[13px]">{card.title}</h2>
        {card.canUndo && (
          <FieldChip tone="ghost" onClick={() => void card.undo()}>
            <Undo2 aria-hidden />
            Undo
          </FieldChip>
        )}
        <Button size="sm" className="rounded-full bg-success text-success-foreground hover:bg-success/85" onClick={card.looksRight}>
          <Check aria-hidden />
          {card.canUndo ? "Looks right" : "Done"}
        </Button>
      </header>
      {card.entries.map((entry) => (
        <FiledFileRow key={entry.file.docId} entry={entry} card={card} onChip={onChip} />
      ))}
      {card.suggestionCount > 1 && (
        <div className="flex items-center justify-end border-t px-3.5 py-2.5">
          <Button variant="secondary" size="sm" disabled={card.entries.some((e) => !!e.busy || e.asking)} onClick={() => void card.acceptAll()}>
            <Check aria-hidden />
            Accept all {card.suggestionCount}
          </Button>
        </div>
      )}
      {card.canTell ? (
        <AskLine
          className="border-t px-3.5 pb-3 pt-2.5"
          placeholder={card.entries.length === 1 ? "Tell Rooftap what to do with it" : "Tell Rooftap what to do with them"}
          busy={card.entries.some((e) => !!e.busy || e.asking)}
          onAsk={(text) => void card.tell(text)}
        />
      ) : (
        <div className="flex items-center gap-2.5 border-t px-3.5 py-2.5 text-[13.5px] text-muted-foreground">
          <span data-slot="hint-tile" className="grid size-7 flex-none place-items-center rounded-[9px] bg-secondary">
            <Sparkles aria-hidden className="size-3.5" />
          </span>
          Turn on the Assistant to name files from what is in them
        </div>
      )}
      {card.told.map((t) => (
        <FiledTold key={t.id} told={t} card={card} />
      ))}
    </Card>
  );
}

/** One thing told to Rooftap from the card: its answer, then each change with its own Undo. */
function FiledTold({ told, card }: { told: ReturnType<typeof useFiledCard>["told"][number]; card: ReturnType<typeof useFiledCard> }) {
  const shown = told.changes.filter((c) => !c.undone);
  return (
    <div className="border-t" aria-live="polite">
      {(told.state !== "done" || shown.length === 0 || told.held || told.partial) && (
        <div className="flex items-start gap-2.5 px-3.5 py-2 text-[13.5px]">
          <span data-slot="hint-tile" className="grid size-7 flex-none place-items-center rounded-[9px] bg-secondary">
            <Sparkles aria-hidden className="size-3.5" />
          </span>
          <span className="min-w-0 flex-1 pt-1">
            {told.state === "asking" ? (
              <span className="text-muted-foreground">{told.text}</span>
            ) : (
              <span className={told.state === "failed" ? "text-destructive" : undefined}>{told.reply ?? "Done."}</span>
            )}
          </span>
          {told.held && told.state === "done" && !card.entries.some((e) => e.asking && told.docIds.includes(e.row.id)) && (
            <>
              <Button variant="ghost" size="icon-sm" aria-label="Not now" onClick={() => void card.decide(told.id, false)}>
                <X aria-hidden />
              </Button>
              <Button variant="outline" size="sm" className="rounded-full" onClick={() => void card.decide(told.id, true)}>
                Do it
              </Button>
            </>
          )}
        </div>
      )}
      {told.changes.map((c, i) => {
        if (c.undone) return null;
        const Icon = CHANGE_GLYPH[c.module] ?? Check;
        return (
          <div key={i} className={cn("flex items-center gap-2.5 px-3.5 py-2 text-[13.5px]", i > 0 && "border-t")}>
            <span data-slot="hint-tile" className="grid size-7 flex-none place-items-center rounded-[9px] bg-secondary">
              <Icon aria-hidden className="size-3.5" />
            </span>
            {c.href ? (
              <Link href={c.href} className="min-w-0 flex-1 hover:underline">
                {toldLine(c)}
              </Link>
            ) : (
              <span className="min-w-0 flex-1">{toldLine(c)}</span>
            )}
            {c.undo && (
              <FieldChip tone="ghost" onClick={() => void card.undoTold(told.id, i)}>
                <Undo2 aria-hidden />
                Undo
              </FieldChip>
            )}
          </div>
        );
      })}
    </div>
  );
}

function FiledFileRow({
  entry,
  card,
  onChip,
}: {
  entry: FiledEntry;
  card: ReturnType<typeof useFiledCard>;
  onChip: (docId: string, kind: FiledChipKind) => void;
}) {
  const { row, file } = entry;
  const Glyph = DOC_TYPE_GLYPH[row.doc_type] ?? DOC_TYPE_GLYPH.other;
  return (
    <>
      <ListItem className="items-start border-t px-3.5 py-3">
        <ListItemLeading>
          <LeadingTile hue={documentTypeHue(row.doc_type)} Icon={Glyph} size="md" />
        </ListItemLeading>
        <ListItemContent>
          <ListItemTitle>{row.title || row.filename}</ListItemTitle>
          <ListItemMeta className="truncate">
            {file.reading ? <span className="text-muted-foreground">Reading</span> : file.filename}
          </ListItemMeta>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {entry.chips.map((chip, i) => (
              <FieldChip key={`${chip.kind}-${i}`} set={chip.set} onClick={() => onChip(row.id, chip.kind)}>
                {chip.kind === "folder" && <Folder aria-hidden />}
                <span className="truncate">{chip.set ? chip.label : `+ ${chip.label}`}</span>
              </FieldChip>
            ))}
          </div>
        </ListItemContent>
      </ListItem>
      {entry.suggestions.map((s) => {
        const Icon = SUGGESTION_GLYPH[s.kind] ?? Bell;
        return (
          <div key={s.index} className="flex items-center gap-2.5 border-t px-3.5 py-2 text-[13.5px]">
            <span data-slot="hint-tile" className="grid size-7 flex-none place-items-center rounded-[9px] bg-secondary">
              <Icon aria-hidden className="size-3.5" />
            </span>
            <span className="min-w-0 flex-1">{suggestionLine(s)}</span>
            <Button variant="ghost" size="icon-sm" aria-label="Dismiss" onClick={() => card.dismiss(entry, s)}>
              <X aria-hidden />
            </Button>
            <Button variant="outline" size="sm" className="rounded-full" aria-label={suggestionButtonLabel(s)} disabled={!!entry.busy || entry.asking} onClick={() => void card.take(entry, s)}>
              {suggestionAction(s)}
            </Button>
          </div>
        );
      })}
      {entry.done.map((d) => {
        const line = fileActionDoneLine(d);
        const Icon = ACTION_GLYPH[d.kind];
        return (
          <div key={`done-${d.kind}`} className="flex items-center gap-2.5 border-t px-3.5 py-2 text-[13.5px]">
            <span className="grid size-7 flex-none place-items-center rounded-[9px] bg-secondary">
              <Icon aria-hidden className="size-3.5 text-muted-foreground" />
            </span>
            <span className="min-w-0 flex-1">{line.label}</span>
            <Button variant="outline" size="sm" className="rounded-full" render={<Link href={line.href} />}>
              Open
            </Button>
          </div>
        );
      })}
      {entry.actions.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-t px-3.5 py-2.5">
          <span className="text-xs text-muted-foreground">Also add</span>
          {entry.actions.map((kind) => {
            const Icon = ACTION_GLYPH[kind];
            return (
              <FieldChip key={kind} tone="ghost" disabled={!!entry.busy || entry.asking} aria-label={`Add as ${FILE_ACTION_LABEL[kind]}`} onClick={() => void card.act(row.id, kind)}>
                <Icon aria-hidden />
                {entry.busy === kind ? "Adding" : FILE_ACTION_LABEL[kind]}
              </FieldChip>
            );
          })}
        </div>
      )}
    </>
  );
}
