// The starter templates against a fake server that answers as PostgREST does.
import type { SupabaseClient } from '@supabase/supabase-js';
import { expect, it, vi } from 'vitest';
import type { ChecklistTemplate, ChecklistTemplateItem } from '../../types';

vi.mock('../../data/stores', () => ({}));

// eslint-disable-next-line import/first
import { addStarterTemplates } from './starter-templates';
// eslint-disable-next-line import/first
import { STARTER_TEMPLATES } from './checklists';

function server() {
  const tables: Record<string, Record<string, Record<string, unknown>>> = { checklist_templates: {}, checklist_template_items: {} };
  let failOn = '';
  const from = (table: string) => {
    const tests: ((r: Record<string, unknown>) => boolean)[] = [];
    const query = {
      select: () => query,
      eq: (k: string, v: unknown) => (tests.push((r) => r[k] === v), query),
      in: (k: string, v: unknown[]) => (tests.push((r) => v.includes(r[k])), query),
      not: (k: string) => (tests.push((r) => r[k] !== null), query),
      upsert: (rows: Record<string, unknown>[], opts: { ignoreDuplicates?: boolean }) => {
        const added = failOn === table ? [] : rows.filter((r) => !(opts.ignoreDuplicates && tables[table][r.id as string]));
        for (const r of added) tables[table][r.id as string] = r;
        const res = failOn === table ? { data: null, error: new Error('offline') } : { data: added, error: null };
        return { ...res, select: async () => res };
      },
      then: (done: (res: unknown) => void) => done({ data: Object.values(tables[table]).filter((r) => tests.every((t) => t(r))), error: null }),
    };
    return query;
  };
  return {
    client: { from } as unknown as SupabaseClient,
    fail: (table: string) => (failOn = table),
    templates: () => Object.values(tables.checklist_templates) as unknown as ChecklistTemplate[],
    items: () => Object.values(tables.checklist_template_items) as unknown as ChecklistTemplateItem[],
  };
}

const itemCount = STARTER_TEMPLATES.reduce((n, t) => n + t.items.length, 0);

it('adds every starter with its items, once', async () => {
  const db = server();
  expect(await addStarterTemplates(db.client, 'g', 'ava')).toBe(true);
  expect(db.templates()).toHaveLength(STARTER_TEMPLATES.length);
  expect(db.items()).toHaveLength(itemCount);
  expect(await addStarterTemplates(db.client, 'g', 'noa')).toBe(false);
});

it('a deleted starter stays deleted, and is not filled again', async () => {
  const db = server();
  await addStarterTemplates(db.client, 'g', 'ava');
  const gone = db.templates()[0];
  gone.deleted = true;
  expect(await addStarterTemplates(db.client, 'g', 'ava')).toBe(false);
  expect(db.templates().find((t) => t.id === gone.id)?.deleted).toBe(true);
});

it('fills a starter that reached the server without its items', async () => {
  const db = server();
  db.fail('checklist_template_items');
  await expect(addStarterTemplates(db.client, 'g', 'ava')).rejects.toThrow('offline');
  expect(db.items()).toHaveLength(0);
  db.fail('');
  expect(await addStarterTemplates(db.client, 'g', 'ava')).toBe(true);
  expect(db.templates()).toHaveLength(STARTER_TEMPLATES.length);
  expect(db.items()).toHaveLength(itemCount);
});

it('leaves a starter someone emptied alone', async () => {
  const db = server();
  await addStarterTemplates(db.client, 'g', 'ava');
  db.items().forEach((i) => (i.deleted = true));
  expect(await addStarterTemplates(db.client, 'g', 'ava')).toBe(false);
});

it('a renamed starter with its items is enough: the empty copy an older app left next to it is no reason to add', async () => {
  const db = server();
  await addStarterTemplates(db.client, 'g', 'ava');
  const first = db.templates()[0];
  await db.client.from('checklist_templates').upsert([{ ...first, id: 'older', title: 'Our Sunday reset' }], {});
  expect(await addStarterTemplates(db.client, 'g', 'ava')).toBe(false);
  expect(db.items()).toHaveLength(itemCount);
});

it('fills an older app\'s empty starter once, also when the household had that starter and deleted it', async () => {
  const db = server();
  await addStarterTemplates(db.client, 'g', 'ava');
  const first = db.templates()[0];
  first.deleted = true;
  await db.client.from('checklist_templates').upsert([{ ...first, id: 'older', deleted: false }], {});
  expect(await addStarterTemplates(db.client, 'g', 'ava')).toBe(true);
  expect(db.items().filter((i) => i.template_id === 'older').length).toBeGreaterThan(0);
  expect(await addStarterTemplates(db.client, 'g', 'ava')).toBe(false);
});
