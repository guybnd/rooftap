'use client';

import { CommentLine } from '@/components/comment-line';
import { useDataCache } from '@/lib/data-cache';
import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { cn } from '@/lib/utils';
import type { CostItem, CostCadence, CostCategory, GroupMember } from '@homeup/core';
import { useCostRow, type CostRowNote, CATEGORY_META, CADENCE_LABEL, formatMoney, commentRowAction, currencySymbol, type MemberProfiles, COST_CADENCE_OPTIONS, memberLabel, type SegmentOption } from '@homeup/core';
import { CATEGORY_ICON, CategoryGlyph } from './category-glyph';
import { EditableText } from '@/components/ui/editable-text';
import {
  ListItem,
  ListItemLeading,
  ListItemContent,
  ListItemTitle,
  ListItemMeta,
  ListItemTrailing,
  ListItemBody,
} from '@/components/ui/list-item';
import { PortalChipRow, type PortalChipDef } from '@/components/ui/portal-chip';
import { MessageSquare, Paperclip, Pencil, Trash2, CalendarClock, Landmark, MoreHorizontal } from "@/components/ui/icons";
import { AssigneePicker } from '../setup/assignee-picker';
import { PopMenu, MenuItem, MenuLabel, MenuDivider } from '../setup/pop-menu';
import { useRowContextMenu, withRowMenu } from '@/components/ui/row-context-menu';
import { CostDocuments } from './cost-documents';

import { LinkedDocuments } from '@/components/documents/linked-documents';
import { listCostDocumentPaths, listDocumentsForEntity } from '@/lib/documents';
import { findReminderTaskId, reminderKey, useModules } from '@homeup/core';
import { useLongPress as useSharedLongPress, HOLD_FILL_DELAY_MS } from '@/hooks/use-long-press';
import { DragNumberField } from '@/components/ui/drag-number-field';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { SearchablePicker,} from '@/components/ui/searchable-picker';

// FLUX-198: elements that own their own pointer interaction never start a hold
// (mirrors groceries' NO_HOLD — buttons/inputs/links/the category+cadence chips).
const NO_HOLD = 'button, input, textarea, select, a, label, [data-no-swipe]';

// FLUX-198: thin wrapper over the shared useLongPress that opens this row's
// overflow menu as a bottom sheet on hold — same pattern as grocery-item-card.tsx.
function useRowLongPress(onFire: () => void) {
  const { handlers: shared, consumeClick, progress } = useSharedLongPress(onFire, true, {
    trackProgress: true,
    fillDelayMs: HOLD_FILL_DELAY_MS,
    moveCancelRatio: 0.1,
  });

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    if (e.pointerType === 'mouse') return; // desktop: hover-⋯ / right-click instead of hold
    if ((e.target as HTMLElement).closest(NO_HOLD)) return;
    shared.onPointerDown(e);
  }, [shared]);

  const onContextMenu = useCallback((e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest(NO_HOLD)) return;
    e.preventDefault();
    onFire();
  }, [onFire]);

  const onClickCapture = useCallback((e: React.MouseEvent) => {
    if (consumeClick()) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, [consumeClick]);

  return {
    progress,
    handlers: { onPointerDown, onContextMenu, onClickCapture },
  };
}

interface CostCardProps {
  item: CostItem;
  groupId: string;
  groupMembers: GroupMember[];
  memberProfiles: MemberProfiles;
  onPatch: (id: string, change: Partial<CostItem>) => void;
  onRequestDelete: (item: CostItem) => void;
  onEdit: (item: CostItem) => void;
}

// FLUX-239: the hold menu's Amount/Cadence/Category quick-editors reuse the
// same option shapes as the full edit modal (cost-modal.tsx).
const CADENCE_SEGMENTS: SegmentOption<CostCadence>[] = COST_CADENCE_OPTIONS.map((c) => ({
  value: c,
  label: CADENCE_LABEL[c],
}));

const NOTE_TONE: Record<CostRowNote['tone'], string | undefined> = { muted: undefined, success: 'text-success', warning: 'text-warning', danger: 'text-destructive' };

export function CostCard({
  item,
  groupId,
  groupMembers,
  memberProfiles,
  onPatch,
  onRequestDelete,
  onEdit,
}: CostCardProps) {
  const [expanded, setExpanded] = useState<'docs' | null>(null);
  const { currentUserId } = useDataCache();
  const { note, categoryChoices, patch, setCadence, comments } = useCostRow({ item, currentUserId, memberProfiles, onPatch });
  const [holdMenuOpen, setHoldMenuOpen] = useState(false);
  const [docCount, setDocCount] = useState<number | null>(null);
  // FLUX-109: bumped whenever a docs panel mutates, to recompute the eager count.
  const [docsBump, setDocsBump] = useState(0);
  // FLUX-116: the reminder task this cost's expiry generated, to surface "Open reminder".
  const [reminderTaskId, setReminderTaskId] = useState<string | null>(null);
  const router = useRouter();
  const modules = useModules();
  // Modules: the "Open reminder" link needs household and costs; the reminder
  // itself is still created and synced (module-features.ts).
  const reminderLinked = modules.feature('tasks.from-cost');
  // Modules: documents-store files linked to this bill need documents and
  // costs (module-features.ts). The bill's own attachments (legacy
  // cost_documents, including mirrored grocery receipts) belong to Costs and
  // always show.
  const docsLinked = modules.feature('documents.costs');

  // FLUX-109: eagerly compute the attachment count so the collapsed badge shows
  // it without expanding. Combines legacy cost_documents + store-linked documents,
  // deduped by storage path (mirrors the LinkedDocuments panel's own dedup) so a
  // dual-written file isn't counted twice.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const supabase = createClient();
      const [legacyPaths, storeDocs] = await Promise.all([
        listCostDocumentPaths(supabase, item.id),
        docsLinked ? listDocumentsForEntity(supabase, 'cost_item', item.id) : Promise.resolve([]),
      ]);
      if (cancelled) return;
      const legacy = new Set(legacyPaths);
      const storeExtra = storeDocs.filter((d) => !legacy.has(d.storage_path)).length;
      setDocCount(legacyPaths.length + storeExtra);
    })().catch(() => {
      // Not read and never kept here: the card shows without its files.
    });
    return () => { cancelled = true; };
  }, [item.id, docsBump, docsLinked]);

  // FLUX-116: find the reminder task (contract or discount) for this cost.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!reminderLinked || (!item.end_date && !item.discount_end_date)) { setReminderTaskId(null); return; }
      const supabase = createClient();
      const contract = await findReminderTaskId(supabase, item.group_id, reminderKey('cost', item.id, 'contract'));
      const discount = contract ?? await findReminderTaskId(supabase, item.group_id, reminderKey('cost', item.id, 'discount'));
      if (!cancelled) setReminderTaskId(discount);
    })();
    return () => { cancelled = true; };
  }, [item.id, item.group_id, item.end_date, item.discount_end_date, reminderLinked]);

  const cat = CATEGORY_META[item.category];

  const iconBtn =
    'flex items-center justify-center h-8 w-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted flex-shrink-0 transition-colors';

  const longPress = useRowLongPress(() => setHoldMenuOpen(true));
  // Hearth §13.7 "Row menu": right-click with a mouse; touch keeps the hold sheet.
  const rowMenu = useRowContextMenu(() => ({
    title: item.name,
    kind: 'Cost',
    actions: [
      !!reminderTaskId && { id: 'reminder', label: 'Open reminder', group: 'open', icon: 'open', run: () => router.push(`/tasks?focus=${reminderTaskId}`) },
      {
        id: 'cadence',
        label: 'Cadence',
        group: 'set',
        icon: 'repeat',
        value: CADENCE_LABEL[item.cadence],
        options: COST_CADENCE_OPTIONS.map((c) => ({ id: c, label: CADENCE_LABEL[c], checked: item.cadence === c, run: () => setCadence(c) })),
      },
      {
        id: 'category',
        label: 'Category',
        group: 'set',
        icon: 'move',
        value: CATEGORY_META[item.category].label,
        options: categoryChoices.map((c) => ({ id: c, label: CATEGORY_META[c].label, checked: item.category === c, run: () => patch({ category: c }) })),
      },
      {
        id: 'assign',
        label: 'Paid by',
        group: 'set',
        icon: 'assign',
        value: item.assigned_to ? memberLabel(item.assigned_to, memberProfiles) : undefined,
        options: [
          { id: 'none', label: 'Nobody yet', checked: !item.assigned_to, run: () => patch({ assigned_to: null }) },
          ...groupMembers.map((m) => ({
            id: m.user_id,
            label: memberLabel(m.user_id, memberProfiles),
            checked: item.assigned_to === m.user_id,
            run: () => patch({ assigned_to: m.user_id }),
          })),
        ],
      },
      { id: 'files', label: 'Files', group: 'edit', icon: 'note', value: docCount ? String(docCount) : undefined, run: () => setExpanded('docs') },
      commentRowAction(comments.count, comments.open),
      { id: 'edit', label: 'Edit details', group: 'edit', icon: 'edit', run: () => onEdit(item) },
      { id: 'delete', label: 'Delete', group: 'danger', icon: 'delete', danger: true, run: () => onRequestDelete(item) },
    ],
  }));

  // Portals (PC1-7): attachments + comments open in place (neutral); the
  // reminder leaves for Tasks (accent). A portal with nothing behind it yet
  // prints nothing on the row (PC7): the hold menu's Files and Comments rows
  // are how the first one gets added (task-row.tsx does the same).
  const portalChips: PortalChipDef[] = [];
  if ((docCount != null && docCount > 0) || expanded === 'docs') {
    portalChips.push({
      key: 'docs',
      icon: <Paperclip className="h-3 w-3" />,
      label: docCount != null && docCount > 0 ? `${docCount} file${docCount === 1 ? '' : 's'}` : 'Files',
      tone: 'neutral',
      onOpen: () => setExpanded((cur) => (cur === 'docs' ? null : 'docs')),
    });
  }
  if (reminderLinked && reminderTaskId) {
    portalChips.push({
      key: 'reminder',
      icon: <CalendarClock className="h-3 w-3" />,
      label: 'Reminder',
      tone: 'accent',
      onOpen: () => router.push(`/tasks?focus=${reminderTaskId}`),
    });
  }

  return (
    <div data-focus-id={item.id}>
      <ListItem
        expanded={!!expanded}
        holdProgress={longPress.progress}
        {...withRowMenu(longPress.handlers, rowMenu)}
        className={cn(
          'items-center gap-2.5 py-2.5 pr-3 pl-4 transition-colors select-none [-webkit-touch-callout:none]',
          'bg-card hover:bg-accent/50'
        )}
      >
        <ListItemLeading className="gap-1">
          {/* Category chip (Hearth §6 cost tenant): the category's glyph in a
              neutral chip, also the quick category menu. */}
          <PopMenu
            align="left"
            width="w-44"
            triggerLabel={`Category: ${cat.label}`}
            triggerClassName="flex items-center justify-center rounded-[9px] transition-opacity hover:opacity-80 flex-shrink-0"
            trigger={<CategoryGlyph category={item.category} />}
          >
            {(close) => (
              <>
                <MenuLabel>Category</MenuLabel>
                {categoryChoices.map((c) => {
                  const Icon = CATEGORY_ICON[c];
                  return (
                  <MenuItem
                    key={c}
                    active={item.category === c}
                    icon={<Icon className="h-3.5 w-3.5" />}
                    onClick={() => {
                      if (c !== item.category) patch({ category: c });
                      close();
                    }}
                  >
                    {CATEGORY_META[c].label}
                  </MenuItem>
                  );
                })}
              </>
            )}
          </PopMenu>
        </ListItemLeading>

        <ListItemContent>
          <ListItemTitle>
            <EditableText
              value={item.name}
              onCommit={(v) => { if (v.trim()) patch({ name: v.trim() }); }}
              hasChanged={(next, prev) => next.trim() !== prev}
              triggerClassName="truncate hover:text-primary transition-colors"
              inputClassName="w-full bg-muted border border-input rounded px-2 py-0.5 text-sm text-foreground"
              triggerTitle="Click to edit"
            >
              {item.name}
            </EditableText>
            {item.bank_source && (
              <span title="From Up" aria-label="From Up" className="flex-shrink-0 text-muted-foreground">
                <Landmark className="h-3 w-3" />
              </span>
            )}
            {item.is_estimate && <span className="flex-shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium uppercase text-muted-foreground">est</span>}
          </ListItemTitle>

          {/* At most two fragments (H6), so one middle dot: when, then the provider. The full dates live in the editor. */}
          {(note || item.provider) && (
            <ListItemMeta className="flex-nowrap">
              {note && <span className={cn('shrink-0 tabular-nums', NOTE_TONE[note.tone])}>{note.text}</span>}
              {note && item.provider && (
                <span aria-hidden className="shrink-0 text-muted-foreground/40">
                  ·
                </span>
              )}
              {item.provider && <span className="min-w-0 truncate">{item.provider}</span>}
            </ListItemMeta>
          )}

          {portalChips.length > 0 && <PortalChipRow chips={portalChips} overflowTitle="More" className="mt-1" />}

          {/* HOUP-894 (badge B): the newest comment under the row; a tap opens the comments sheet. */}
          {comments.line && <CommentLine {...comments.line} onOpen={comments.open} />}
        </ListItemContent>

        {/* Trailing: max two elements (H2) — amount+cadence reads as the one
            value, the payer avatar as the one identity. Overflow trigger is a
            control, not a third "element". */}
        <ListItemTrailing className="gap-2 text-sm">
          {/* Value: amount over its cadence word, one stacked unit so the row's
              content column keeps its width on a phone. */}
          <span className="flex flex-col items-end flex-shrink-0 leading-tight">
            <EditableText
              value={(item.amount / 100).toString()}
              onCommit={(v) => {
                const cents = Math.round(parseFloat(v || '0') * 100);
                patch({ amount: cents });
              }}
              hasChanged={(next) => Math.round(parseFloat(next || '0') * 100) !== item.amount}
              type="number"
              triggerClassName="font-semibold tabular-nums text-foreground hover:text-primary transition-colors"
              inputClassName="w-20 bg-muted border border-input rounded px-2 py-0.5 text-foreground text-right"
              triggerTitle="Click to edit amount"
            >
              {formatMoney(item.amount)}
            </EditableText>
            <PopMenu
              align="right"
              width="w-36"
              triggerLabel={`Cadence: ${CADENCE_LABEL[item.cadence]}`}
              triggerClassName="text-xs text-muted-foreground hover:text-foreground rounded -mr-1 px-1 hover:bg-muted transition-colors flex-shrink-0"
              trigger={CADENCE_LABEL[item.cadence]}
            >
              {(close) => (
                <>
                  <MenuLabel>Frequency</MenuLabel>
                  {COST_CADENCE_OPTIONS.map((c) => (
                    <MenuItem
                      key={c}
                      active={item.cadence === c}
                      onClick={() => {
                        if (c !== item.cadence) setCadence(c);
                        close();
                      }}
                    >
                      {CADENCE_LABEL[c]}
                    </MenuItem>
                  ))}
                </>
              )}
            </PopMenu>
          </span>

          {/* Assignee (who pays) */}
          <AssigneePicker
            value={item.assigned_to}
            groupMembers={groupMembers}
            memberProfiles={memberProfiles}
            onChange={(uid) => patch({ assigned_to: uid || null })}
          />

          {/* Overflow — quick-edit amount/cadence/category, files, edit / delete.
              Also the hold-to-edit target (FLUX-198): hold opens this same menu
              as a bottom sheet on touch. FLUX-239: enriched with the same
              amount/cadence/category controls as the full edit modal so common
              edits don't need the modal round-trip. */}
          <PopMenu
            align="right"
            width="w-72"
            triggerClassName={iconBtn}
            triggerLabel="More actions"
            trigger={<MoreHorizontal className="h-4 w-4" />}
            open={holdMenuOpen}
            onOpenChange={setHoldMenuOpen}
            mobileSheet
            previewContent={
              <>
                <CategoryGlyph category={item.category} />
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{item.name}</span>
                <span className="shrink-0 text-sm font-semibold tabular-nums text-foreground">
                  {formatMoney(item.amount)}
                </span>
              </>
            }
          >
            {(close) => (
              <>
                <MenuLabel>Amount</MenuLabel>
                <div className="px-3.5 pb-2.5">
                  <DragNumberField
                    value={item.amount / 100}
                    onChange={(v) => patch({ amount: Math.round((v ?? 0) * 100) })}
                    step={1}
                    min={0}
                    precision={2}
                    prefix={currencySymbol()}
                    placeholder="0.00"
                    ariaLabel="Amount"
                  />
                </div>

                <MenuLabel>Cadence</MenuLabel>
                <div className="px-3.5 pb-2.5">
                  <SegmentedControl
                    options={CADENCE_SEGMENTS}
                    value={item.cadence}
                    onChange={setCadence}
                    wrap
                    size="sm"
                    ariaLabel="Cadence"
                  />
                </div>

                <MenuLabel>Category</MenuLabel>
                <div className="px-3.5 pb-2.5">
                  <SearchablePicker
                    options={categoryChoices.map((c) => ({ value: c, primary: CATEGORY_META[c].label }))}
                    value={item.category}
                    onChange={(category) => patch({ category: category as CostCategory })}
                    placeholder="Category…"
                    searchPlaceholder="Search…"
                    ariaLabel="Category"
                  />
                </div>

                <MenuDivider />
                <MenuItem
                  icon={<Paperclip className="h-3.5 w-3.5" />}
                  trailing={
                    <span className="text-xs text-muted-foreground">
                      {docCount != null && docCount > 0 ? docCount : 'Add'}
                    </span>
                  }
                  onClick={() => {
                    setExpanded('docs');
                    close();
                  }}
                >
                  Files
                </MenuItem>
                <MenuItem
                  icon={<MessageSquare className="h-3.5 w-3.5" />}
                  trailing={<span className="text-xs text-muted-foreground">{comments.count > 0 ? comments.count : 'Add'}</span>}
                  onClick={() => {
                    comments.open();
                    close();
                  }}
                >
                  Comments
                </MenuItem>
                <MenuDivider />
                <MenuItem
                  icon={<Pencil className="h-3.5 w-3.5" />}
                  onClick={() => {
                    onEdit(item);
                    close();
                  }}
                >
                  Edit details
                </MenuItem>
                <MenuDivider />
                <MenuItem
                  danger
                  icon={<Trash2 className="h-3.5 w-3.5" />}
                  onClick={() => {
                    onRequestDelete(item);
                    close();
                  }}
                >
                  Delete
                </MenuItem>
              </>
            )}
          </PopMenu>
        </ListItemTrailing>
      </ListItem>
      {rowMenu.menu}

      {/* Expandable: documents */}
      {expanded && (
        <ListItemBody expanded={!!expanded}>
          <div className="space-y-2">
            <CostDocuments costItemId={item.id} groupId={groupId} onCountChange={() => setDocsBump((b) => b + 1)} />
            {/* FLUX-105: documents linked from the central store (coexists with legacy above) */}
            {docsLinked && (
              <LinkedDocuments entityType="cost_item" entityId={item.id} onCountChange={() => setDocsBump((b) => b + 1)} />
            )}
          </div>
        </ListItemBody>
      )}
    </div>
  );
}
