'use client';

// The rows under an Assistant reply (assistant-reply-items.ts), read live from
// the household's stores. A store opens only when the reply links one of its
// items and its module is on, so a chat with no item links syncs nothing new.

import { useCallback, useMemo } from 'react';
import { useReconnectSync, useStoreHelpers } from '../data/create-group-store';
import { useRows } from '../data/use-rows';
import { apartments$, checklistItems$, checklists$, documents$, recipes$, shopperWants$ } from '../data/stores';
import { useModules } from '../modules-store';
import { syncedGroupId } from '../store-modules';
import { replyItemRefs, replyItemRows, type ReplyItemRow } from '../assistant-reply-items';

function byId<T extends { id: string }>(rows: readonly T[]): Record<string, T> {
  const out: Record<string, T> = {};
  for (const row of rows) out[row.id] = row;
  return out;
}

export function useReplyItems(
  groupId: string | null | undefined,
  text: string | null | undefined,
  currentUserId: string | null | undefined,
): { rows: ReplyItemRow[]; toggleToTry: ((id: string) => void) | null } {
  const modules = useModules();
  const refs = useMemo(() => replyItemRefs(text), [text]);
  const kinds = useMemo(() => new Set(refs.map((r) => r.kind)), [refs]);
  const open = (kind: string, store$: { collection: string }) =>
    kinds.has(kind as never) ? syncedGroupId(store$, groupId, modules.enabled) : undefined;

  const recipesStore$ = recipes$(open('recipe', recipes$));
  const checklistsStore$ = checklists$(open('checklist', checklists$));
  const itemsStore$ = checklistItems$(open('checklist', checklistItems$));
  const wantsStore$ = shopperWants$(open('watch', shopperWants$));
  const listingsStore$ = apartments$(open('listing', apartments$));
  const documentsStore$ = documents$(open('document', documents$));
  useReconnectSync(documentsStore$);
  useReconnectSync(recipesStore$);
  useReconnectSync(checklistsStore$);
  useReconnectSync(itemsStore$);
  useReconnectSync(wantsStore$);
  useReconnectSync(listingsStore$);

  // Only the rows the reply links (and the linked lists' items), each through useRows: the arrays keep
  // their identity until one of those rows changes, so the rows below rebuild on a real change, including
  // an edit Legend makes in place, and a change to any other row redraws nothing.
  const linked = useMemo(() => {
    const ids = { recipe: new Set<string>(), checklist: new Set<string>(), watch: new Set<string>(), listing: new Set<string>(), document: new Set<string>() };
    for (const ref of refs) (ids as Record<string, Set<string> | undefined>)[ref.kind]?.add(ref.id);
    return ids;
  }, [refs]);
  const recipeRows = useRows(recipesStore$, (r) => linked.recipe.has(r.id));
  const checklistRows = useRows(checklistsStore$, (l) => linked.checklist.has(l.id));
  const items = useRows(itemsStore$, (i) => linked.checklist.has(i.checklist_id));
  const watchRows = useRows(wantsStore$, (w) => linked.watch.has(w.id));
  const listingRows = useRows(listingsStore$, (a) => linked.listing.has(a.id));
  const { document: linkedFiles } = linked;
  const documentRows = useRows(documentsStore$, (d) => linkedFiles.has(d.id));

  const rows = useMemo(
    () =>
      replyItemRows(refs, {
        recipes: byId(recipeRows),
        checklists: byId(checklistRows),
        checklistItems: items,
        watches: byId(watchRows),
        listings: byId(listingRows),
        documents: byId(documentRows),
        viewer: currentUserId,
      }),
    [refs, recipeRows, checklistRows, items, watchRows, listingRows, documentRows, currentUserId],
  );

  const { patchRow } = useStoreHelpers(recipesStore$, currentUserId);
  const canToTry = modules.server('recipes.to-try');
  const toggle = useCallback(
    (id: string) => {
      const r = recipesStore$[id].peek();
      if (r) patchRow(id, { to_try: !r.to_try });
    },
    [recipesStore$, patchRow],
  );

  const toggleToTry = canToTry ? toggle : null;
  return useMemo(() => ({ rows, toggleToTry }), [rows, toggleToTry]);
}
