'use client';

// Adds the starter checklist templates to a household, once. The server is
// asked first, deleted rows included: the synced store never holds a template
// deleted before this device's first pull, so seeding from the store brought
// deleted ones back, empty. A template and its items go straight to the server
// in that order, so none arrives without its items.

import { useEffect } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getStoreEnvironment } from '../../data/store-environment';
import { syncStoreNow } from '../../data/create-group-store';
import { checklistTemplateItems$, checklistTemplates$ } from '../../data/stores';
import { reportError } from '../../report';
import type { ChecklistTemplate, ChecklistTemplateItem } from '../../types';
import { STARTER_TEMPLATES, starterTemplateRows } from './checklists';

/** The server fills the times. */
function forServer<T extends ChecklistTemplate | ChecklistTemplateItem>(row: T): Omit<T, 'created_at' | 'updated_at'> {
  const { created_at: _c, updated_at: _u, ...rest } = row;
  return rest;
}

/**
 * Adds the starters this household never had, and the items of one that
 * reached the server without any. A deleted starter stays deleted. Returns
 * whether anything was added.
 */
export async function addStarterTemplates(
  supabase: SupabaseClient,
  groupId: string,
  userId: string | null | undefined,
): Promise<boolean> {
  const { data, error } = await supabase
    .from('checklist_templates')
    .select('id, template_key, deleted')
    .eq('group_id', groupId)
    .not('template_key', 'is', null);
  if (error) throw error;
  const known = (data ?? []) as Pick<ChecklistTemplate, 'id' | 'template_key' | 'deleted'>[];
  const live = known.filter((t) => !t.deleted);

  let filled = new Set<string>();
  if (live.length > 0) {
    // Deleted items count: someone emptied that template on purpose.
    const items = await supabase.from('checklist_template_items').select('template_id').in('template_id', live.map((t) => t.id));
    if (items.error) throw items.error;
    filled = new Set((items.data ?? []).map((i) => (i as { template_id: string }).template_id));
  }

  const templates: ChecklistTemplate[] = [];
  const items: ChecklistTemplateItem[] = [];
  for (const starter of STARTER_TEMPLATES) {
    const rows = known.filter((t) => t.template_key === starter.key);
    if (rows.length === 0) {
      const fresh = starterTemplateRows(starter, { groupId, createdBy: userId });
      templates.push(fresh.template);
      items.push(...fresh.items);
      continue;
    }
    // An empty one next to a filled one is a copy an older app left there: nothing is missing.
    const alive = rows.filter((t) => !t.deleted);
    const empty = alive.some((t) => filled.has(t.id)) ? undefined : alive[0];
    if (empty) items.push(...starterTemplateRows(starter, { groupId, templateId: empty.id }).items);
  }
  if (items.length === 0) return false;

  // Never over a row that is there: another device may have added it, or
  // changed it, since the read above.
  const add = async (table: string, rows: object[]) => {
    const res = await supabase.from(table).upsert(rows, { onConflict: 'id', ignoreDuplicates: true }).select('id');
    if (res.error) throw res.error;
    return (res.data ?? []).length > 0;
  };
  const addedTemplates = templates.length > 0 && (await add('checklist_templates', templates.map(forServer)));
  const addedItems = await add('checklist_template_items', items.map(forServer));
  return addedTemplates || addedItems;
}

// Households checked since the app started, so each page visit does not ask again.
const checked = new Set<string>();

/** Makes sure the household has its starter templates. For the pages that list templates. */
export function useStarterTemplates(groupId: string | null | undefined, userId: string | null | undefined): void {
  useEffect(() => {
    if (!groupId || checked.has(groupId) || !getStoreEnvironment().isOnline()) return;
    checked.add(groupId);
    addStarterTemplates(getStoreEnvironment().supabase, groupId, userId)
      .then((added) => {
        if (!added) return;
        syncStoreNow(checklistTemplates$(groupId) as never);
        syncStoreNow(checklistTemplateItems$(groupId) as never);
      })
      .catch((error) => {
        checked.delete(groupId);
        reportError('Adding the starter templates failed:', error);
      });
  }, [groupId, userId]);
}
