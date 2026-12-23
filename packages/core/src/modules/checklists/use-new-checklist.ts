'use client';

// The New checklist page on web and phone: a list from scratch or from a
// template, with a date that shows on Home when Tasks is on.

import { useMemo, useState } from 'react';
import { useReconnectSync } from '../../data/create-group-store';
import { pageReady } from '../../data/page-ready';
import { checklists$, checklistTemplateItems$, checklistTemplates$, householdTasks$ } from '../../data/stores';
import { useRows } from '../../data/use-rows';
import { useStoreLoaded } from '../../data/use-store-loaded';
import { useModules } from '../../modules-store';
import { compareStrings } from '../../sort';
import type { ChecklistTemplate, ChecklistType } from '../../types';
import { saveNewChecklist } from './checklist-runs';
import { buildChecklist, instantiateTemplate, typeDescription, typeMeta } from './checklists';
import { useStarterTemplates } from './starter-templates';

export interface NewChecklistInput {
  groupId: string | null | undefined;
  currentUserId: string | null;
  /** The day a link asks for (`?date=YYYY-MM-DD`, Home's "add to this day"). Anything else is ignored. */
  linkDate?: string | string[] | null;
  /** Goes to the list once it is made. */
  openList: (id: string) => void;
}

export function useNewChecklist({ groupId, currentUserId, linkDate, openList }: NewChecklistInput) {
  const id = groupId ?? undefined;
  const modules = useModules();
  // A dated list makes its to-do only with Tasks and Checklists on. Off: the date stays on the list.
  const linkTasks = modules.feature('tasks.checklists');
  const templates$ = checklistTemplates$(id);
  const templateItems$ = checklistTemplateItems$(id);
  useReconnectSync(checklists$(id));
  useReconnectSync(templates$);
  useReconnectSync(templateItems$);
  useReconnectSync(householdTasks$(linkTasks ? id : undefined));
  const loaded = useStoreLoaded(templates$);
  // The starters are offered here too, before anyone has opened the templates page.
  useStarterTemplates(id, currentUserId);

  const templateRows = useRows(templates$);
  const templateItems = useRows(templateItems$);
  const templates = useMemo(
    () =>
      [...templateRows]
        .sort((a, b) => compareStrings(a.title, b.title))
        .map((template) => {
          const count = templateItems.filter((i) => i.template_id === template.id).length;
          return { template, meta: `${typeMeta(template.default_type ?? 'plain').label} · ${count} ${count === 1 ? 'item' : 'items'}` };
        }),
    [templateRows, templateItems],
  );

  const asked = typeof linkDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(linkDate) ? linkDate : '';
  const [title, setTitle] = useState('');
  const [type, setType] = useState<ChecklistType>('plain');
  const [dated, setDated] = useState(!!asked);
  const [date, setDate] = useState(asked);
  const scheduledDate = dated && date ? date : null;
  const canCreate = !!title.trim() && (!dated || !!date);

  return {
    ready: pageReady(loaded, templateRows),
    /** Whether a date puts the list on Home. */
    showsOnHome: linkTasks,
    title,
    setTitle,
    type,
    setType,
    typeHint: typeDescription(type, { linkedTask: linkTasks, logCosts: modules.feature('costs.from-checklists') }),
    dated,
    setDated,
    date,
    setDate,
    canCreate,
    create: () => {
      if (!id || !canCreate) return;
      const list = buildChecklist({ groupId: id, title, type, scheduledDate, createdBy: currentUserId });
      saveNewChecklist(list, [], { linkTasks });
      openList(list.id);
    },
    templates,
    createFrom: (template: ChecklistTemplate) => {
      const made = instantiateTemplate({
        template,
        items: templateItems.filter((i) => i.template_id === template.id),
        scheduledDate,
        createdBy: currentUserId,
      });
      saveNewChecklist(made.checklist, made.items, { linkTasks });
      openList(made.checklist.id);
    },
  };
}
