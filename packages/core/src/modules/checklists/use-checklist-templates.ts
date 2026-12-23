'use client';

// The checklist templates of a household, once for the phone and the web
// page: the starters, the list, the editor's fields and its save. Each app
// draws the list and the editor.

import { useEffect, useMemo, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { useReconnectSync, useStoreHelpers } from '../../data/create-group-store';
import { checklistTemplateItems$, checklistTemplates$ } from '../../data/stores';
import { useRows } from '../../data/use-rows';
import { useStoreLoaded } from '../../data/use-store-loaded';
import { dialog } from '../../dialog-store';
import { useModules } from '../../modules-store';
import { reportError } from '../../report';
import { compareCreatedAt } from '../../sort';
import type { ChecklistTemplate, ChecklistTemplateItem, ChecklistType } from '../../types';
import type { TemplateDraftItem } from './checklist-parts';
import { STARTER_TEMPLATES, buildTemplate, buildTemplateItem, centsToDollars, deterministicId, dollarsToCents, typeDescription, typeMeta } from './checklists';

/**
 * Write any missing starter templates as seeded rows (idempotent by template_key).
 * Kept out of the exports: only useStarterTemplates knows which ones were deleted,
 * so a screen that wrote them itself would bring those back.
 */
function seedStarterTemplates(opts: {
  existing: readonly Pick<ChecklistTemplate, 'template_key'>[];
  groupId: string;
  createdBy?: string | null;
  writeTemplate: (t: ChecklistTemplate) => void;
  writeTemplateItem: (i: ChecklistTemplateItem) => void;
}): void {
  const existingKeys = new Set(
    opts.existing.map((t) => t.template_key).filter((k): k is string => !!k),
  );
  for (const starter of STARTER_TEMPLATES) {
    if (existingKeys.has(starter.key)) continue;
    // Deterministic id keyed by (group, template_key): if two clients seed the
    // same starter concurrently/offline, both mint the SAME id and upsert-on-id
    // merges them into one row instead of duplicating.
    const tpl = buildTemplate({
      id: deterministicId(`checklist_template:${opts.groupId}:${starter.key}`),
      groupId: opts.groupId,
      title: starter.title,
      defaultType: starter.default_type,
      defaultCadenceDays: starter.default_cadence_days ?? null,
      templateKey: starter.key,
      createdBy: opts.createdBy ?? null,
    });
    opts.writeTemplate(tpl);
    starter.items.forEach((it, idx) =>
      opts.writeTemplateItem(
        buildTemplateItem({
          id: deterministicId(`checklist_template_item:${opts.groupId}:${starter.key}:${idx}`),
          templateId: tpl.id,
          groupId: opts.groupId,
          label: it.label,
          order: idx,
          defaultCostCents: it.default_cost_cents ?? null,
        }),
      ),
    );
  }
}

/**
 * Gives a household the starter templates it never had. It asks the server
 * which ones it had, deleted ones too, and waits for the device's own rows:
 * a starter has a fixed id and a store write is an upsert, so writing one that
 * exists would bring a deleted starter back or undo an edited one. With no
 * answer (offline) nothing is written; the next visit asks again.
 */
export function useStarterTemplates(groupId: string | null | undefined, userId: string | null | undefined, getClient: () => SupabaseClient): void {
  const templates$ = checklistTemplates$(groupId);
  const templateItems$ = checklistTemplateItems$(groupId);
  const { writeRow: writeTemplate } = useStoreHelpers(templates$, userId);
  const { writeRow: writeTemplateItem } = useStoreHelpers(templateItems$, userId);
  const loaded = useStoreLoaded(templates$, templateItems$);
  useEffect(() => {
    if (!groupId || !loaded) return;
    let stale = false;
    void (async () => {
      const { data, error } = await getClient().from('checklist_templates').select('template_key').eq('group_id', groupId).not('template_key', 'is', null);
      if (error) reportError('Reading the starter templates failed:', error);
      if (stale || error) return;
      seedStarterTemplates({ existing: (data ?? []) as Pick<ChecklistTemplate, 'template_key'>[], groupId, createdBy: userId, writeTemplate, writeTemplateItem });
    })();
    return () => {
      stale = true;
    };
  }, [groupId, userId, loaded, getClient, writeTemplate, writeTemplateItem]);
}

/** What the editor hands back. */
export interface TemplateDraft {
  title: string;
  defaultType: ChecklistType;
  cadenceDays: number | null;
  items: TemplateDraftItem[];
}

const NO_ITEMS: ChecklistTemplateItem[] = [];

export function useChecklistTemplates(groupId: string | null | undefined, userId: string | null | undefined, getClient: () => SupabaseClient) {
  const templates$ = checklistTemplates$(groupId);
  const templateItems$ = checklistTemplateItems$(groupId);
  useReconnectSync(templates$);
  useReconnectSync(templateItems$);
  useStarterTemplates(groupId, userId, getClient);

  const templateRows = useRows(templates$);
  const templates = useMemo(() => [...templateRows].sort((a, b) => compareCreatedAt(a.created_at, b.created_at)), [templateRows]);
  const items = useRows(templateItems$);
  const itemsByTemplate = useMemo(() => {
    const map = new Map<string, ChecklistTemplateItem[]>();
    for (const it of items) map.set(it.template_id, [...(map.get(it.template_id) ?? []), it]);
    for (const list of map.values()) list.sort((a, b) => a.order - b.order);
    return map;
  }, [items]);
  const itemsOf = (id: string | null) => (id ? itemsByTemplate.get(id) : undefined) ?? NO_ITEMS;

  const template = useStoreHelpers(templates$, userId);
  const templateItem = useStoreHelpers(templateItems$, userId);

  // The editor: closed, open on a new template (id null), or on one of the list.
  const [open, setOpen] = useState<{ id: string | null } | null>(null);
  const editing = open?.id ? (templates.find((t) => t.id === open.id) ?? null) : null;
  const close = () => setOpen(null);

  const save = (draft: TemplateDraft) => {
    if (!groupId) return;
    const title = draft.title.trim();
    const cadence = draft.defaultType === 'repeating' ? draft.cadenceDays : null;
    const lines = draft.items
      .filter((d) => d.label.trim())
      .map((d, order) => ({ id: d.existingId, label: d.label.trim(), order, cost: draft.defaultType === 'shopping' ? dollarsToCents(d.costDollars) : null }));
    let templateId = editing?.id;
    if (editing) {
      template.patchRow(editing.id, { title, default_type: draft.defaultType, default_cadence_days: cadence });
      const kept = new Set(lines.map((l) => l.id));
      for (const it of itemsOf(editing.id)) if (!kept.has(it.id)) templateItem.softDeleteRow(it.id);
    } else {
      const made = buildTemplate({ groupId, title, defaultType: draft.defaultType, defaultCadenceDays: cadence, createdBy: userId });
      template.writeRow(made);
      templateId = made.id;
    }
    for (const line of lines) {
      if (line.id) templateItem.patchRow(line.id, { label: line.label, order: line.order, default_cost_cents: line.cost });
      else templateItem.writeRow(buildTemplateItem({ templateId: templateId!, groupId, label: line.label, order: line.order, defaultCostCents: line.cost }));
    }
    close();
  };

  /** Asks, then deletes the template on show and its items. */
  const remove = async () => {
    if (!editing) return;
    if (!(await dialog.confirm({ title: `Delete "${editing.title}"?`, message: "This can't be undone.", destructive: true }))) return;
    for (const it of itemsOf(editing.id)) templateItem.softDeleteRow(it.id);
    template.softDeleteRow(editing.id);
    close();
  };

  return {
    templates,
    /** A row's quiet line: the type (a repeating one says its cadence instead), then the item count. */
    summary: (tpl: ChecklistTemplate) => {
      const cadence = tpl.default_type === 'repeating' ? tpl.default_cadence_days : null;
      const count = itemsOf(tpl.id).length;
      const kind = cadence != null ? `Every ${cadence === 1 ? 'day' : `${cadence} days`}` : typeMeta(tpl.default_type ?? 'plain').label;
      return `${kind} · ${count} ${count === 1 ? 'item' : 'items'}`;
    },
    create: () => setOpen({ id: null }),
    edit: (id: string) => setOpen({ id }),
    /** The editor's props while it is open, with a key that starts it clean for each template. */
    editor: open && {
      key: open.id ?? 'new',
      props: { template: editing, items: itemsOf(open.id), onClose: close, onSave: save, onDelete: editing ? () => void remove() : undefined },
    },
  };
}

export interface TemplateEditorProps {
  /** Null for a new template. */
  template: ChecklistTemplate | null;
  items: ChecklistTemplateItem[];
  onClose: () => void;
  onSave: (draft: TemplateDraft) => void;
  /** E4: delete sits alone at the end of the editor (existing templates only). */
  onDelete?: () => void;
}

/** The editor's fields. It mounts when it opens, so they start from the template. */
export function useTemplateEditor({ template, items, onSave }: TemplateEditorProps) {
  const [title, setTitle] = useState(template?.title ?? '');
  const [type, setType] = useState<ChecklistType>(template?.default_type ?? 'plain');
  const [cadence, setCadence] = useState(template?.default_cadence_days != null ? String(template.default_cadence_days) : '7');
  const [lines, setLines] = useState<TemplateDraftItem[]>(() =>
    items.map((it) => ({ key: it.id, existingId: it.id, label: it.label, costDollars: centsToDollars(it.default_cost_cents) }))
  );
  const [added, setAdded] = useState(0);
  // Modules: type descriptions mention the dashboard only with Tasks and
  // Checklists, and logging a purchase only with Costs and Checklists.
  const modules = useModules();
  const canSave = title.trim() !== '';
  return {
    title,
    setTitle,
    type,
    setType,
    typeNote: typeDescription(type, { linkedTask: modules.feature('tasks.checklists'), logCosts: modules.feature('costs.from-checklists') }),
    cadence,
    setCadence,
    lines,
    addLine: () => {
      setLines((prev) => [...prev, { key: `new-${added}`, existingId: null, label: '', costDollars: '' }]);
      setAdded(added + 1);
    },
    setLine: (key: string, patch: Partial<TemplateDraftItem>) => setLines((prev) => prev.map((d) => (d.key === key ? { ...d, ...patch } : d))),
    removeLine: (key: string) => setLines((prev) => prev.filter((d) => d.key !== key)),
    moveLine: (key: string, by: -1 | 1) =>
      setLines((prev) => {
        const at = prev.findIndex((d) => d.key === key);
        const to = at + by;
        if (at === -1 || to < 0 || to >= prev.length) return prev;
        const next = [...prev];
        [next[at], next[to]] = [next[to], next[at]];
        return next;
      }),
    canSave,
    submit: () => {
      if (!canSave) return;
      const days = Math.round(Number(cadence));
      onSave({ title, defaultType: type, cadenceDays: type === 'repeating' && days > 0 ? days : null, items: lines });
    },
  };
}
