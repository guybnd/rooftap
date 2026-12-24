"use client";

// The two Tidy sheets of Documents (Guy's picks of Dec 23 2026), the web twins
// of apps/mobile components/documents/tidy-sheets.tsx. What they show and do
// is core's use-tidy.ts.
//   TidyListSheet (tidy B, HOUP-1133): what a run changed, with an Undo each.
//   TidyFileSheet (one A and his note "allow editing inline", HOUP-1134): one
//   file, every line it would change, each open to a change by hand.
import type { ReactNode } from "react";
import { documentTypeHue, tidiedWords, useTidyFile, type TidiedFile, type TidyChoice, type TidyField, type TidyFile, type TidyFileLine, type TidyFileOptions, type TidyList, TIDY_PAPER_LOOK } from "@homeup/core";
import { DOC_TYPE_GLYPH } from "@/components/documents/doc-type-glyph";
import { DatePicker } from "@/components/date-picker";
import { AskLine } from "@/components/ui/ask-line";
import { Button } from "@/components/ui/button";
import { CardSheet } from "@/components/ui/card-sheet";
import { FolderGlyph } from "@/components/ui/folder-picture";
import { Check, FolderPlus, Loader2, Pencil, Sparkles, Undo2 } from "@/components/ui/icons";
import { Input } from "@/components/ui/input";
import { LeadingTile } from "@/components/ui/leading-tile";
import { ListItem, ListItemContent, ListItemLeading, ListItemMeta, ListItemTitle, ListItemTrailing } from "@/components/ui/list-item";
import { PickChip } from "@/components/ui/pick-chip";
import { stickerAttrs } from "@/components/ui/sticker";
import { TagInput } from "@/components/ui/tag-input";
import { cn } from "@/lib/utils";

function TidiedRow({ file, onUndo }: { file: TidiedFile; onUndo: () => void }) {
  return (
    <ListItem className="items-center px-0">
      <ListItemLeading>
        <LeadingTile hue={documentTypeHue(file.docType)} Icon={DOC_TYPE_GLYPH[file.docType] ?? DOC_TYPE_GLYPH.other} size="md" />
      </ListItemLeading>
      <ListItemContent className={cn(file.undone && "opacity-50")}>
        <ListItemTitle className="truncate">{file.title}</ListItemTitle>
        <ListItemMeta className="truncate">{tidiedWords(file)}</ListItemMeta>
      </ListItemContent>
      <ListItemTrailing>
        <Button variant="outline" size="sm" disabled={file.undone} aria-label={`Undo ${file.title}`} onClick={onUndo}>
          {file.undone ? "Undone" : "Undo"}
        </Button>
      </ListItemTrailing>
    </ListItem>
  );
}

export function TidyListSheet({ list }: { list: TidyList }) {
  return (
    <CardSheet open={list.open} onOpenChange={(next) => !next && list.close()}>
      {(contentRef) => (
        <div className="px-4 pb-2 pt-1 sm:p-5">
          <h2 className="mb-2 font-heading text-lg">{list.title}</h2>
          <div ref={contentRef} className="-mr-1 max-h-[55vh] overflow-y-auto pr-1">
            <div className="divide-y border-t">
              {list.files.map((file) => (
                <TidiedRow key={file.docId} file={file} onUndo={() => list.undo(file.docId)} />
              ))}
            </div>
          </div>
          <div className="mt-3 flex gap-2.5">
            {list.waiting > 0 && (
              <Button variant="outline" className="h-[42px] flex-1" onClick={list.more}>
                Tidy {list.waiting} more
              </Button>
            )}
            <Button className="h-[42px] flex-1" onClick={list.close}>
              Good
            </Button>
          </div>
        </div>
      )}
    </CardSheet>
  );
}

/** The file over its lines, so they can be checked against it: a photo as it is, anything else as a sheet of paper that says what is known of it. */
function FilePicture({ tidy: { paper, picture } }: { tidy: TidyFile }) {
  const photo = picture && picture.url !== null;
  return (
    <div aria-hidden {...stickerAttrs({ drop: "l", dropColor: "var(--pop-tone-glow)" }, cn("pointer-events-none mx-auto mb-3 w-[172px] -rotate-[1.5deg] overflow-hidden rounded-[8px] border-[2.5px] border-[var(--pop-ink,var(--border))]", photo ? "h-[124px]" : "px-3.5 py-2.5 font-mono text-[10.5px] font-medium leading-normal"), { background: TIDY_PAPER_LOOK.fill, color: TIDY_PAPER_LOOK.ink })}>
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        picture.url && <img src={picture.url} alt="" className="size-full object-cover object-top" />
      ) : (
        <>
          <strong className="block text-center text-xs uppercase">{paper?.heading}</strong>
          {paper?.rows.map((r) => (
            <p key={r.label} className="flex justify-between gap-2">
              {r.label && <span className="shrink-0">{r.label}</span>}
              <span className={cn("truncate", !r.label && "mx-auto")}>{r.value}</span>
            </p>
          ))}
        </>
      )}
    </div>
  );
}

/** One line: its name, what it would be and what it was. A tap on the words opens them for a change; the switch goes back to what the file holds, and to the change again. */
function Line({ line: { field, label, value, was, switch: way }, tidy, tagSuggestions }: { line: TidyFileLine; tidy: TidyFile; tagSuggestions: string[] }) {
  const open = tidy.editing === field;
  const toggle = () => tidy.edit(open ? null : field);
  return (
    <div data-slot="tidy-line" className="flex min-h-11 items-center gap-2.5 border-t py-[5px] text-sm">
      <span className="w-[62px] shrink-0 text-muted-foreground">{label}</span>
      {open ? (
        <div className="min-w-0 flex-1 py-0.5">
          <Editor field={field} tidy={tidy} tagSuggestions={tagSuggestions} />
        </div>
      ) : (
        <button type="button" onClick={toggle} title={`Edit ${label.toLowerCase()}`} className="min-w-0 flex-1 text-left font-semibold">
          <span className="block break-words">{value}</span>
          {was && <span className="block truncate text-xs font-medium text-muted-foreground">was {was}</span>}
        </button>
      )}
      <button type="button" onClick={toggle} aria-label={open ? "Done" : `Edit ${label.toLowerCase()}`} className={LINE_BUTTON}>
        {open ? <Check aria-hidden className="size-4" /> : <Pencil aria-hidden className="size-4" />}
      </button>
      {way && !open ? (
        <button type="button" onClick={() => tidy.switchLine(field)} aria-label={way === "back" ? `Keep ${label.toLowerCase()} as it was` : `Change ${label.toLowerCase()} again`} className={LINE_BUTTON}>
          {way === "back" ? <Undo2 aria-hidden className="size-4" /> : <Sparkles aria-hidden className="size-4" />}
        </button>
      ) : (
        <span className="w-[30px] shrink-0" />
      )}
    </div>
  );
}

const LINE_BUTTON = "grid size-[30px] shrink-0 place-items-center rounded-full text-muted-foreground hover:text-foreground";

function Choices({ choices, label, children }: { choices: TidyChoice[]; label: string; children?: ReactNode }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-x-1.5 gap-y-2">
      {choices.map((c) => (
        <PickChip key={c.key} role="radio" on={c.on} label={c.label} glyph={c.icon ? (ink) => <FolderGlyph icon={c.icon!} size={14} color={ink} /> : undefined} onClick={c.pick} />
      ))}
      {children}
    </div>
  );
}

function Editor({ field, tidy, tagSuggestions }: { field: TidyField; tidy: TidyFile; tagSuggestions: string[] }) {
  const draft = tidy.draft!;
  if (field === "title")
    return (
      <Input
        value={draft.title}
        onChange={(e) => tidy.set("title", e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) tidy.edit(null);
        }}
        onFocus={(e) => e.target.select()}
        aria-label="Name"
        autoFocus
        className="h-10"
      />
    );
  if (field === "docType") return <Choices choices={tidy.typeChoices} label="Type" />;
  if (field === "folder") {
    const { choices, more } = tidy.folderChoices;
    return (
      <Choices choices={choices} label="Folder">
        {more > 0 && <PickChip Icon={FolderPlus} on={false} label={`Show all ${more}`} onClick={tidy.showAllFolders} />}
      </Choices>
    );
  }
  if (field === "tags") return <TagInput tags={draft.tags} onChange={(tags) => tidy.set("tags", tags)} suggestions={tagSuggestions} placeholder="Add a tag" />;
  return <DatePicker value={draft.expiryDate ?? ""} onChange={(date) => tidy.set("expiryDate", date || null)} />;
}

function TidyFileForm({ tagSuggestions, ...options }: TidyFileOptions & { tagSuggestions: string[] }) {
  const tidy = useTidyFile(options);
  const { file, draft } = tidy;
  if (!file) return null;
  return (
    <>
      <h2 className="sr-only">Tidy this file</h2>
      <FilePicture tidy={tidy} />
      {draft ? (
        tidy.lines.map((line) => <Line key={line.field} line={line} tidy={tidy} tagSuggestions={tagSuggestions} />)
      ) : (
        <p aria-live="polite" className="flex min-h-[220px] items-center justify-center gap-2.5 text-sm text-muted-foreground">
          <Loader2 aria-hidden className="size-4 animate-spin" />
          <span className="truncate">Reading {file.title || file.filename}</span>
        </p>
      )}
      {draft && tidy.failed && (
        <div className="flex items-center justify-between gap-2 pt-2 text-xs text-destructive">
          Couldn&apos;t read this file. You can still change it here.
          <Button variant="ghost" size="sm" onClick={tidy.again}>
            Try again
          </Button>
        </div>
      )}
      <AskLine className="mt-2.5" placeholder="Or tell it, like call it Mazda rego" busy={tidy.reading} onAsk={tidy.tell} />
      <div className="mt-3 flex gap-2.5">
        <Button variant="outline" className="h-[42px] flex-1" onClick={tidy.close}>
          Keep as it was
        </Button>
        <Button className="h-[42px] flex-1" disabled={!tidy.canSave} onClick={tidy.save}>
          Save
        </Button>
      </div>
    </>
  );
}

export function TidyFileSheet(props: TidyFileOptions & { tagSuggestions: string[] }) {
  return (
    <CardSheet open={!!props.doc} onOpenChange={(next) => !next && props.onClose()} className="max-h-[88dvh]">
      {(contentRef) => (
        // Mounts with the sheet's content, so each opening reads its file afresh.
        <div ref={contentRef} className="max-h-[calc(88dvh-1rem)] overflow-y-auto px-4 pb-2 pt-1 sm:p-5">
          <TidyFileForm {...props} />
        </div>
      )}
    </CardSheet>
  );
}
