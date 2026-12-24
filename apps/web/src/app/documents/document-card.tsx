'use client';

import { useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { docTypeLabel, type UnifiedDocument } from '@/lib/documents';
import { PopMenu, MenuItem, MenuDivider } from '@/app/setup/pop-menu';
import { useRowContextMenu, withRowMenu } from '@/components/ui/row-context-menu';
import {
  useFileSuggestions,
  documentMetadataValue,
  documentExpiryLabel,
  documentRowMenu,
  expiryDaysOf,
  documentExpiryBand,
  documentTypeHue,
  pinLabel,
  DOCUMENT_EXPIRY_BAND_COLOR,
  popPick,
  memberLabel,
  confirmDeleteDocument,
  documentFooter,
  documentName,
  metadataSummary,
  serviceLabel,
  timeAgo,
} from '@homeup/core';
import { usePopLook } from '@/hooks/use-pop-look';
import { dragItem, useCarriedClass } from '@/components/ui/folder-drag';
import { LeadingTile, TickedTile } from '@/components/ui/leading-tile';
import { NameSwap, TileJump } from '@/components/ui/name-swap';
import { PinTile, type PinTileProps } from '@/components/ui/pin-tile';
import { useLongPress } from '@/hooks/use-long-press';
import { rowMotionClass, type RowMotion } from '@/components/documents/folder-browser';
import { stopRow, useRowLongPress } from '@/components/documents/use-row-long-press';
import { useDocumentActions } from '@/components/documents/use-document-actions';
import { ListItem, ListItemLeading, ListItemContent, ListItemTitle, ListItemMeta, ListItemTrailing } from '@/components/ui/list-item';
import { PortalChipRow, type PortalChipDef } from '@/components/ui/portal-chip';
import { DocumentPreview } from '@/components/documents/document-preview';
import { DOC_TYPE_GLYPH } from '@/components/documents/doc-type-glyph';
import { DocumentEditModal } from '@/components/documents/document-edit-modal';
import type { DocumentLink, DocumentSource, CostItem } from '@homeup/core';
import {
  CalendarClock,
  CalendarPlus,
  Check,
  Eye,
  FileText,
  FolderInput,
  ListChecks,
  MoreHorizontal,
  Pencil,
  Pin,
  Share2,
  Sparkles,
  Trash2,
} from "@/components/ui/icons";

/**
 * The explorer table's column widths, shared by its header row and each
 * document and folder row so they line up. Hidden below xl, where the
 * preview pane needs the room, except the expiry column.
 */
export const DOC_TABLE_COLUMNS = {
  type: 'hidden w-28 shrink-0 xl:block',
  expires: 'w-28 shrink-0',
  added: 'hidden w-24 shrink-0 2xl:block',
  menu: 'w-9 shrink-0 justify-end',
};

// Only expired and soon take a status hue, as a word (H2).
const EXPIRY_TONE_CLASS = { expired: 'text-destructive', soon: 'text-warning', later: undefined };

export const SOURCE_LABEL: Record<DocumentSource, string> = {
  capture: 'Capture', cost: 'Costs', warranty: 'Warranties', grocery: 'Groceries', other: 'Other',
};

/** A pinned file's tile (HOUP-1138). A right-click, or a hold on touch, gives the file's menu. */
function PinnedTile({ onMenuAt, onClick, active, ...props }: Omit<PinTileProps, 'onClick'> & { onClick: () => void; onMenuAt: (x: number, y: number) => void; active: boolean }) {
  const pressed = useRef({ x: 0, y: 0 });
  const hold = useLongPress(() => onMenuAt(pressed.current.x, pressed.current.y), true);
  return (
    <PinTile
      {...props}
      aria-current={active || undefined}
      onPointerDown={(e) => {
        if (e.pointerType === 'mouse') return;
        pressed.current = { x: e.clientX, y: e.clientY };
        hold.handlers.onPointerDown(e);
      }}
      onClick={() => {
        if (!hold.consumeClick()) onClick();
      }}
    />
  );
}

export function DocumentCard({
  doc, docLinks, costItems, costNames, memberProfiles, reminderTaskId, onOpenReminder, onOpenLink, onToggleTag, onMoveToFolder, onAddToCalendar, onTidy, pin = null, onChanged, onDelete, motion,
  onSelect, selecting, selected, onToggleSelect, layout = 'list', active = false, onActivate, renaming = false, jumping = false,
}: {
  doc: UnifiedDocument;
  docLinks: DocumentLink[];
  costItems: CostItem[];
  costNames: Record<string, string>;
  memberProfiles: Record<string, { email: string; name: string | null; avatar: string | null }>;
  reminderTaskId: string | null;
  /** Null when the reminder's task can't be opened (Tasks off). */
  onOpenReminder: ((taskId: string) => void) | null;
  onOpenLink: (link: Pick<DocumentLink, 'entity_type' | 'entity_id'>) => void;
  onToggleTag: (tag: string) => void;
  /** Called with the store id, after adopting a legacy file if it needed one. */
  onMoveToFolder: (storeId: string) => void;
  /** Documents' "Add to calendar" (calendar.event-documents); undefined hides it. Called with the store id. */
  onAddToCalendar?: (storeId: string) => void;
  /** Opens the Tidy sheet; undefined where the server can't. Called with the store id. */
  onTidy?: (storeId: string) => void;
  /** Pins it to the top of the page, or takes it off (core filing.pinOf); null hides it. */
  pin?: { pinned: boolean; toggle: () => void } | null;
  onChanged: () => Promise<void> | void;
  /** Takes the document off the list now and deletes it behind that. */
  onDelete: () => void;
  motion: RowMotion;
  /** Starts select mode with this document ticked. */
  onSelect: () => void;
  /** Select mode: a tap or a hold ticks the row instead of opening it. */
  selecting: boolean;
  selected: boolean;
  onToggleSelect: () => void;
  /** 'table': the wide explorer's one-line row, with type, expiry and added columns (DOC_TABLE_COLUMNS). 'pin': its tile among the pinned files. */
  layout?: 'list' | 'table' | 'pin';
  /** The file the explorer's preview pane shows. */
  active?: boolean;
  /** Set by the explorer: a click picks the file for the preview pane and a double-click opens it. */
  onActivate?: () => void;
  /** Tidy gives it a new name right now: the old one leaves and the new one comes in. */
  renaming?: boolean;
  /** Something was just done to it by a drop at the top: its tile jumps. */
  jumping?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [holdMenuOpen, setHoldMenuOpen] = useState(false);
  const carried = useCarriedClass(doc.key);

  // HOUP-1056: suggestions nobody answered yet open the Filed card again for this file.
  const suggested = useFileSuggestions(doc);

  const longPress = useRowLongPress(() => (selecting ? onToggleSelect() : setHoldMenuOpen(true)));
  // Hearth §13.7 "Row menu": right-click with a mouse (outside select mode).
  const rowMenu = useRowContextMenu(() =>
    selecting
      ? null
      : documentRowMenu(doc, {
          suggested,
          preview: () => setPreviewing(true),
          openReminder: reminderTaskId && onOpenReminder ? () => onOpenReminder(reminderTaskId) : null,
          setReminder: reminderTaskId ? null : () => void createReminder(),
          move: () => void ensureStored().then((id) => id && onMoveToFolder(id)),
          addToCalendar: onAddToCalendar ? () => void ensureStored().then((id) => id && onAddToCalendar(id)) : null,
          share: () => void share(),
          tidy: onTidy ? () => void ensureStored().then((id) => id && onTidy(id)) : null,
          pin,
          select: onSelect,
          edit: () => void ensureStored().then((id) => id && setEditing(true)),
          remove,
          busy,
        })
  );

  // Meta (FLUX-125, Hearth §6 Document row): type, then one fact. A
  // document with an expiry shows when it expires (warn < 30d), since that
  // is what it is filed for; otherwise how long ago it was added.
  const expiryDays = expiryDaysOf(doc);
  const expiry = expiryDays != null && doc.expiryDate ? documentExpiryLabel(expiryDays, doc.expiryDate) : null;
  const added = timeAgo(doc.createdAt);
  const TypeGlyph = DOC_TYPE_GLYPH[doc.docType] ?? FileText;
  // Pop only (CSS): a band down the left edge says expired (red) or expiring soon (gold).
  // The wide table has its own Expires column, so it skips the band.
  const look = usePopLook();
  const band = layout === 'table' ? null : documentExpiryBand(expiryDays);
  const metaFields = metadataSummary(doc.docType, doc.metadata);
  // Footer: who filed it and where it came from (core documentFooter, same on both apps).
  const footer = documentFooter(doc, (id) => memberLabel(id, memberProfiles), costNames);

  const remove = () =>
    void confirmDeleteDocument(doc).then((yes) => {
      if (yes) onDelete();
    });

  const { busy, storeId, ensureStored, share, createReminder } = useDocumentActions(doc, onChanged);

  // FLUX-271 (Hearth §6 portal contract): tags, reminder, and cost-item links
  // consolidated into ONE PortalChipRow instead of three hand-rolled chip
  // rows. Order: tags, then reminder (if set), then cost links. Only store
  // docs have portals — legacy docs render their own minimal static line
  // below instead (they have nothing to filter/open).
  const portalChips: PortalChipDef[] = doc.storeId
    ? [
        ...doc.tags.map((t) => ({
          key: `tag-${t}`,
          label: `#${t}`,
          tone: 'neutral' as const,
          onOpen: () => onToggleTag(t),
        })),
        ...(reminderTaskId && onOpenReminder
          ? [{
              key: 'reminder',
              icon: <CalendarClock className="h-3 w-3" />,
              label: 'Reminder',
              // PC5 (FLUX-1554): navigates away to /tasks — leaves the section.
              tone: 'accent' as const,
              onOpen: () => onOpenReminder(reminderTaskId),
            }]
          : []),
        ...docLinks.map((link) => ({
          key: `link-${link.id}`,
          label: serviceLabel(link.entity_type, link.entity_id, costNames),
          // PC5 (FLUX-1554): navigates away to the linked item's section (or recipe).
          tone: 'accent' as const,
          onOpen: () => onOpenLink(link),
        })),
      ]
    : [];

  const open = () => {
    if (selecting) onToggleSelect();
    else if (onActivate) onActivate();
    else setPreviewing(true);
  };
  const name = documentName(doc);
  const tile = <LeadingTile hue={documentTypeHue(doc.docType)} Icon={TypeGlyph} size="md" />;
  const title = (
    <ListItemTitle>
      {name}
      {/* HOUP-1055: a suggestion from the read nobody took or dismissed yet. */}
      {suggested && <span role="img" aria-label="Has a suggestion" className="ml-1.5 inline-block size-1.5 rounded-full bg-muted-foreground align-middle" />}
    </ListItemTitle>
  );

  const overlays = (
    <>
      {/* The preview portals to the body, but React still bubbles its
          events through this row: its clicks (the backdrop's close among
          them) must not reach the row and reopen it, nor start a hold. */}
      {previewing && (
        <div className="contents" {...stopRow}>
          <DocumentPreview
            filename={doc.filename}
            storagePath={doc.storagePath}
            bucket={doc.bucket}
            label={doc.title}
            onClose={() => setPreviewing(false)}
          />
        </div>
      )}
      {editing && storeId && (
        <DocumentEditModal
          doc={{ ...doc, storeId, legacy: false }}
          docLinks={docLinks}
          costItems={costItems}
          onClose={() => setEditing(false)}
          onSaved={onChanged}
        />
      )}
    </>
  );

  if (layout === 'pin') {
    return (
      <>
        <PinnedTile
          name={name}
          hue={documentTypeHue(doc.docType)}
          Icon={selecting && selected ? Check : TypeGlyph}
          active={active && !selecting}
          onMenuAt={rowMenu.openAt}
          onContextMenu={rowMenu.onContextMenu}
          onClick={open}
          onDoubleClick={() => onActivate && !selecting && setPreviewing(true)}
        />
        {rowMenu.menu}
        {overlays}
      </>
    );
  }

  return (
    <ListItem
      className={cn(
        'cursor-pointer select-none [-webkit-touch-callout:none]',
        layout === 'table' ? 'items-center gap-3 px-3 py-2.5' : 'items-start px-3.5 py-3',
        active && !selecting && 'bg-primary/10 hover:bg-primary/15',
        rowMotionClass(motion),
        carried
      )}
      // M3: tapping the row opens the file. Clicks from the portalled menu
      // and sheets bubble here through React's tree, so only a click that
      // landed on the row itself counts.
      onClick={(e) => {
        if (!e.currentTarget.contains(e.target as Node)) return;
        open();
      }}
      onDoubleClick={(e) => {
        if (!onActivate || selecting || !e.currentTarget.contains(e.target as Node)) return;
        setPreviewing(true);
      }}
      {...dragItem(doc.key)}
      data-ticked={(selecting && selected) || undefined}
      aria-selected={selecting ? selected : onActivate ? active : undefined}
      // Legacy files get the same hold-to-edit menu; ensureStored adopts one
      // the first time an action needs a store row.
      holdProgress={longPress.progress}
      data-doc-band={band ?? undefined}
      style={band ? ({ '--row-band': popPick(look, DOCUMENT_EXPIRY_BAND_COLOR[band]) } as React.CSSProperties) : undefined}
      {...withRowMenu(longPress.handlers, rowMenu)}
    >
      {rowMenu.menu}
      {band && <span aria-hidden className="pop-row-band" />}
      <ListItemLeading>
        {/* A ticked file's tile turns into its tick. The tile wears the type's colour. */}
        {selecting && selected ? (
          <TickedTile hue={documentTypeHue(doc.docType)} Icon={Check} />
        ) : (
          renaming || jumping ? <TileJump name={name} now={jumping}>{tile}</TileJump> : tile
        )}
      </ListItemLeading>
      <ListItemContent className="gap-0.5">
        {/* The keyboard path to the preview (a pointer taps the row). Not a
            <button>: a hold that starts on the title must still open the
            menu, and NO_HOLD skips buttons. */}
        <span
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              open();
            }
          }}
          className="block min-w-0 w-full rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          {renaming ? <NameSwap name={name}>{title}</NameSwap> : title}
        </span>
        {layout === 'table' ? (
          // The explorer's row: one quiet line under the name, the category
          // fields when it has them, else what it belongs to or who filed it.
          // Type, expiry and added date sit in their own columns.
          <p className="truncate text-xs text-muted-foreground">
            {metaFields.length > 0
              ? metaFields.map((f) => `${f.label} ${documentMetadataValue(f.value)}`).join(', ')
              : footer || doc.filename}
          </p>
        ) : (
          <>
          {/* Meta grammar (§6 Document row, H6): type, one dot, one fact.
              HOUP-253: no flex-nowrap, so a long fragment wraps on a phone. */}
          <ListItemMeta>
            <span>
              {docTypeLabel(doc.docType)}
              {' · '}
              {expiry ? (
                <span className={EXPIRY_TONE_CLASS[expiry.tone]}>{expiry.text}</span>
              ) : (
                (added ? added.replace(/^Just now$/, 'just now') : 'just now')
              )}
            </span>
          </ListItemMeta>

          {/* Per-category sub-fields, read-only (FLUX-133), as one quiet line. */}
          {metaFields.length > 0 && (
            <p className="truncate text-xs text-muted-foreground">
              {metaFields.map((f) => `${f.label} ${documentMetadataValue(f.value)}`).join(', ')}
            </p>
          )}

          {/* Portal line (FLUX-271, Hearth §6 PC): tags filter in place, the
              reminder and cost links leave the section. Legacy files have no
              portals; what they belong to reads in the footer instead. */}
          {!selecting && doc.storeId && portalChips.length > 0 && (
            // FLUX-1554: no fixed overflowTitle — the overflow can mix tags
            // and links, so the component's default "More" fits both.
            <PortalChipRow chips={portalChips} className="mt-1" />
          )}

          {footer && <p className="mt-0.5 truncate text-xs text-muted-foreground/80">{footer}</p>}
          </>
        )}
      </ListItemContent>

      {layout === 'table' && (
        <>
          <span className={cn(DOC_TABLE_COLUMNS.type, 'truncate text-xs text-muted-foreground')}>{docTypeLabel(doc.docType)}</span>
          <span className={cn(DOC_TABLE_COLUMNS.expires, 'truncate text-xs text-muted-foreground', expiry && EXPIRY_TONE_CLASS[expiry.tone])}>
            {expiry ? expiry.text.replace(/^expires /, '') : 'None'}
          </span>
          <span className={cn(DOC_TABLE_COLUMNS.added, 'truncate text-xs tabular-nums text-muted-foreground')}>
            {added ? added.replace(/^Just now$/, 'just now') : 'just now'}
          </span>
        </>
      )}
      {selecting && layout === 'table' && <span className={DOC_TABLE_COLUMNS.menu} />}
      {!selecting && (
      <ListItemTrailing {...stopRow} className={layout === 'table' ? DOC_TABLE_COLUMNS.menu : undefined}>
        {/* FLUX-234: hold anywhere on the row opens this same menu as a bottom
            sheet (see longPress above); the trigger covers non-touch users. */}
          <PopMenu
            align="right"
            triggerClassName={cn(
              layout !== 'table' && '-mr-1.5 -mt-1',
              'flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground'
            )}
            triggerLabel="More actions"
            trigger={<MoreHorizontal className="h-4 w-4" />}
            open={holdMenuOpen}
            onOpenChange={setHoldMenuOpen}
            mobileSheet
            previewContent={
              <>
                <TypeGlyph className="h-5 w-5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
                  {doc.title || doc.filename}
                </span>
              </>
            }
          >
            {(close) => (
              <>
                {/* FLUX-271: the in-row "+ Link" add-button was retired (Hearth: add
                    buttons belong to the editor) — linking to a cost item now lives in
                    this edit sheet's "Linked costs" field. */}
                {suggested && (
                  <MenuItem icon={<Sparkles className="h-3.5 w-3.5" />} onClick={() => { close(); suggested.open(); }}>
                    {suggested.label}
                  </MenuItem>
                )}
                <MenuItem icon={<ListChecks className="h-3.5 w-3.5" />} onClick={() => { close(); onSelect(); }}>
                  Select
                </MenuItem>
                <MenuItem
                  icon={<Pencil className="h-3.5 w-3.5" />}
                  onClick={() => {
                    close();
                    void ensureStored().then((id) => id && setEditing(true));
                  }}
                >
                  Edit details
                </MenuItem>
                {/* FLUX-271: the in-row "+ Reminder" add-button was retired — creating a
                    reminder for a doc without one lives here instead (a reminder tied
                    to an expiry date is created/kept in sync from the edit sheet). */}
                {!reminderTaskId && (
                  <MenuItem icon={<CalendarClock className="h-3.5 w-3.5" />} onClick={() => { close(); void createReminder(); }}>
                    Set reminder
                  </MenuItem>
                )}
                <MenuItem
                  icon={<FolderInput className="h-3.5 w-3.5" />}
                  onClick={() => {
                    close();
                    void ensureStored().then((id) => id && onMoveToFolder(id));
                  }}
                >
                  Move to folder
                </MenuItem>
                {pin && (
                  <MenuItem icon={<Pin className="h-3.5 w-3.5" />} onClick={() => { close(); pin.toggle(); }}>
                    {pinLabel(pin.pinned)}
                  </MenuItem>
                )}
                {onTidy && (
                  <MenuItem
                    icon={<Sparkles className="h-3.5 w-3.5" />}
                    onClick={() => {
                      close();
                      void ensureStored().then((id) => id && onTidy(id));
                    }}
                  >
                    Tidy
                  </MenuItem>
                )}
                {onAddToCalendar && (
                  <MenuItem
                    icon={<CalendarPlus className="h-3.5 w-3.5" />}
                    onClick={() => {
                      close();
                      void ensureStored().then((id) => id && onAddToCalendar(id));
                    }}
                  >
                    Add to calendar
                  </MenuItem>
                )}
                <MenuItem icon={<Share2 className="h-3.5 w-3.5" />} onClick={() => { close(); void share(); }}>
                  Share
                </MenuItem>
                {/* The row's own tap previews; this is its name in the menu,
                    where the retired trailing preview icon used to be. */}
                <MenuItem icon={<Eye className="h-3.5 w-3.5" />} onClick={() => { close(); setPreviewing(true); }}>
                  Preview
                </MenuItem>
                <MenuDivider />
                <MenuItem danger disabled={busy} icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => { close(); remove(); }}>
                  Delete
                </MenuItem>
              </>
            )}
          </PopMenu>
      </ListItemTrailing>
      )}

      {overlays}
    </ListItem>
  );
}
