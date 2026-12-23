import { describe, expect, it } from 'vitest';
import { SHOW_ITEMS_TOOL, changeCaption, changeFromRun, changesFromRun, changeVerb, describeProposal, toolStatus } from './assistant-api';
import { changeGroupUndo } from '../../assistant-undo';
import { focusLink, focusParam } from './assistant-links';
import { SHOWABLE_MODULES, changeGroups, shownGroups } from './assistant-view';

describe('changeFromRun', () => {
  it('takes the new id from a create result', () => {
    const c = changeFromRun('create_task', 'household', { title: 'Cancel Uber One' }, JSON.stringify({ id: 't1', title: 'Cancel Uber One' }));
    expect(c).toMatchObject({ tool: 'create_task', module: 'household', verb: 'added', id: 't1' });
    expect(c.summary).toContain('Cancel Uber One');
  });

  it('falls back to an _id argument', () => {
    expect(changeFromRun('update_task', 'household', { task_id: 't2', title: 'x' }, 'not json').id).toBe('t2');
  });

  it('has no id when neither says one', () => {
    expect(changeFromRun('set_meal', 'meals', { date: '2026-11-08' }, '{"ok":true}').id).toBeNull();
  });
});

describe('where a change opens', () => {
  it('takes the link a tool result names', () => {
    const c = changeFromRun('save_recipe', 'recipes', { title: 'Zucchini ribbons' }, '{"id":"r1","link":"/recipes/r1"}');
    expect(c.href).toBe('/recipes/r1');
  });

  it('opens a list item in its section, scrolled to it', () => {
    expect(changeFromRun('create_task', 'household', {}, '{"id":"t1"}').href).toBe('/tasks?focus=t1');
    expect(changeFromRun('update_grocery_item', 'groceries', { grocery_item_id: 'g1' }, '{"ok":true}').href).toBe('/groceries?focus=g1');
    expect(changeFromRun('add_care_job', 'home-care', {}, '{"id":"c1"}').href).toBe('/setup?view=care&focus=c1');
    expect(changeFromRun('add_insurance_policy', 'insurance', {}, '{"id":"p1"}').href).toBe('/insurance?policy=p1');
  });

  it('gives a removed item nothing to open, and ignores outside links', () => {
    expect(changeFromRun('delete_task', 'household', { task_id: 't1' }).href).toBeNull();
    expect(changeFromRun('watch_item', 'shopper', {}, '{"id":"w1","link":"https://evil.example"}').href).toBeNull();
  });

  it('makes one change per item a tool added at once, in the module it went to', () => {
    const result = JSON.stringify({ items: [{ id: 'g1', module: 'groceries', link: '/groceries?focus=g1' }, { id: 'g2', module: 'groceries' }] });
    const cs = changesFromRun('add_recipe_to_groceries', 'recipes', { recipe_id: 'r1' }, result);
    expect(cs.map((c) => [c.module, c.id, c.href])).toEqual([
      ['groceries', 'g1', '/groceries?focus=g1'],
      ['groceries', 'g2', null],
    ]);
  });

  it('reads the focus id back from a route', () => {
    expect(focusParam(focusLink('cost', 'a b'))).toBe('a b');
    expect(focusParam('?focus=a%20b')).toBe('a b');
    expect(focusParam('view=care&focus=c1')).toBe('c1');
    expect(focusParam('')).toBeNull();
  });
});

describe('change wording', () => {
  it('reads the verb from the tool name', () => {
    expect(changeVerb('create_event')).toBe('added');
    expect(changeVerb('delete_task')).toBe('removed');
    expect(changeVerb('complete_task')).toBe('changed');
  });

  it('captions one or many', () => {
    const one = changeFromRun('create_task', 'household', {}, '{"id":"a"}');
    expect(changeCaption([one], 'Tasks')).toBe('Added to Tasks');
    expect(changeCaption([one, one, one], 'Groceries')).toBe('3 added to Groceries');
    const del = changeFromRun('delete_task', 'household', { task_id: 'b' });
    expect(changeCaption([one, del], 'Tasks')).toBe('2 changes in Tasks');
  });
});

describe('changeGroups', () => {
  it('groups by module, keeps one entry per item and knows the row kind', () => {
    const a = changeFromRun('create_task', 'household', {}, '{"id":"a"}');
    const a2 = changeFromRun('update_task', 'household', { task_id: 'a' });
    const meal = changeFromRun('set_meal', 'meals', { date: '2026-11-08' });
    const groups = changeGroups([a, meal, a2]);
    expect(groups.map((g) => [g.module, g.rowKind, g.changes.length])).toEqual([
      ['household', 'tasks', 1],
      ['meals', null, 1],
    ]);
    expect(groups[0].label).toBe('Tasks');
    expect(groups[0].href).toBe('/tasks');
  });
});

describe('shown items (show_items)', () => {
  it('turns shown groups into titled cards of live rows, dropping unknown modules and empty groups', () => {
    const groups = shownGroups([
      { title: 'Dairy', module: 'groceries', ids: ['a', 'b', 'a'] },
      { title: 'Nights', module: 'meals' as never, ids: ['x'] },
      { title: 'Empty', module: 'groceries', ids: [] },
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ key: 'shown:0', title: 'Dairy', rowKind: 'groceries' });
    expect(groups[0].changes.map((c) => c.id)).toEqual(['a', 'b']);
    expect(SHOWABLE_MODULES).toContain('groceries');
  });

  it('says it is laying out items rather than checking the app', () => {
    expect(toolStatus([{ tool: SHOW_ITEMS_TOOL, module: 'assistant' as never, lookup: true, args: {} }])).toBe('Laying out the items');
    expect(toolStatus([])).toBeNull();
  });
});

describe('changeUndo', () => {
  it('takes back an added item with its delete tool and the id the tool returned', () => {
    expect(changeFromRun('create_cost_item', 'costs', { name: 'Home insurance' }, '{"id":"c1"}').undo).toEqual({ tool: 'delete_cost_item', args: { cost_item_id: 'c1' } });
    expect(changeFromRun('create_task', 'household', {}, '{"id":"t1"}').undo).toEqual({ tool: 'delete_task', args: { task_id: 't1' } });
  });

  it('never deletes by an id from the arguments', () => {
    expect(changeFromRun('create_task', 'household', { task_id: 't9' }, '{"ok":true}').undo).toBeUndefined();
  });

  it('takes a link off with the same arguments, but not a link that was already there', () => {
    const args = { document_id: 'd1', to: 'policy', item_id: 'p1' };
    expect(changeFromRun('link_document', 'documents', args, '{"ok":true}').undo).toEqual({ tool: 'unlink_document', args });
    expect(changeFromRun('link_document', 'documents', args, '{"ok":true,"already_linked":true}').undo).toBeUndefined();
  });

  it('never removes a grocery item that was on the list before', () => {
    const run = (outcome: string) => changeFromRun('create_grocery_item', 'groceries', { name: 'Milk' }, JSON.stringify({ outcome, id: 'g1' })).undo;
    expect(run('already_needed')).toBeUndefined();
    expect(run('back_on_list')).toBeUndefined();
    expect(run('added')).toEqual({ tool: 'delete_grocery_item', args: { grocery_item_id: 'g1' } });
  });

  it('puts a file back with what the server says it held, never with the arguments', () => {
    const args = { documents: [{ document_id: 'd1', current_title: 'IMG 1', title: 'Rego' }] };
    const run = (item: object) => changesFromRun('update_documents', 'documents', args, JSON.stringify({ items: [item] }))[0].undo;
    const undo = { document_id: 'd1', before: { title: null }, wrote: { title: 'Rego' } };
    expect(run({ id: 'd1', undo })).toEqual({ tool: 'update_documents', args: undo });
    expect(run({ id: 'd1' })).toBeUndefined();
    expect(changesFromRun('update_documents', 'documents', args, '{"ok":true,"changed":0,"items":[]}')).toEqual([]);
  });

  it('shows no change for a folder that was there', () => {
    expect(changesFromRun('create_document_folder', 'documents', { folder: 'Car' }, '{"ok":true,"id":"f1","already_there":true}')).toEqual([]);
    expect(changesFromRun('create_document_folder', 'documents', { folder: 'Car' }, '{"ok":true,"id":"f1"}')).toHaveLength(1);
  });

  it('has no Undo for other changes', () => {
    expect(changeFromRun('update_task', 'household', { task_id: 't1' }, '{"ok":true}').undo).toBeUndefined();
  });
});

describe('Undo on groceries that were there before', () => {
  const add = (name: string, result: object) => changeFromRun('create_grocery_item', 'groceries', { name }, JSON.stringify(result));
  const milk = add('Milk', { outcome: 'already_needed', id: 'milk' });
  const butter = add('Butter', { outcome: 'back_on_list', id: 'butter', was: { status: 'have', since: '2026-12-01T03:00:00.000Z', quantity: 1 } });
  const jam = add('Jam', { outcome: 'added', id: 'jam' });
  const undo = (...changes: ReturnType<typeof add>[]) => changeGroupUndo(changeGroups(changes)[0]);

  it('never touches an item that was already on the list, and says so', () => {
    expect(undo(milk)).toBeNull();
    expect(changeCaption([milk], 'Groceries')).toBe('Already in Groceries');
    expect(undo(milk, jam)).toEqual([{ id: 'jam', restore: null }]);
    expect(changeCaption([milk, jam], 'Groceries')).toBe('Added to Groceries, 1 already there');
  });

  it('puts a stocked item back as it was instead of deleting it', () => {
    expect(undo(milk, butter)).toEqual([
      { id: 'butter', restore: { quantity: 1, status: 'have', status_changed_at: '2026-12-01T03:00:00.000Z', last_purchased_at: null, recipe_note: null, recipe_source_id: null } },
    ]);
    expect(butter.undo).toEqual({ tool: 'update_grocery_item', args: { grocery_item_id: 'butter', status: 'have', since: '2026-12-01T03:00:00.000Z', quantity: 1 } });
  });

  it('offers no Undo when the server did not say what an item was', () => {
    expect(undo(add('Butter', { outcome: 'back_on_list', id: 'butter' }), jam)).toBeNull();
  });

  it('follows each item of a recipe', () => {
    const items = [{ id: 'new', module: 'groceries', outcome: 'added' }, { id: 'old', module: 'groceries', outcome: 'back_on_list', was: { status: 'have' } }];
    const steps = changeGroupUndo(changeGroups(changesFromRun('add_recipe_to_groceries', 'recipes', { recipe_id: 'r' }, JSON.stringify({ items })))[0]);
    expect(steps?.map((s) => [s.id, s.restore?.status ?? 'removed'])).toEqual([['new', 'removed'], ['old', 'have']]);
    // An older server's items say nothing of the kind.
    const old = changesFromRun('add_recipe_to_groceries', 'recipes', {}, JSON.stringify({ items: [{ id: 'x', module: 'groceries' }] }));
    expect(changeGroupUndo(changeGroups(old)[0])).toBeNull();
  });

  it('still takes back a to-do, and items whose tool has no undo of its own', () => {
    expect(changeGroupUndo(changeGroups([changeFromRun('create_task', 'household', {}, '{"id":"t"}')])[0])).toEqual([{ id: 't', restore: null }]);
    expect(changeGroupUndo(changeGroups([changeFromRun('create_setup_item', 'setup', {}, '{"id":"s"}')])[0])).toEqual([{ id: 's', restore: null }]);
    expect(changeGroupUndo(changeGroups([changeFromRun('update_task', 'household', { task_id: 't' }, '{"ok":true}')])[0])).toBeNull();
  });
});

describe('the line for files', () => {
  const line = (d: object) => describeProposal('update_documents', 'documents', { documents: [{ document_id: 'd1', current_title: 'IMG 1', ...d }] });

  it('names every change, since it is what the person says yes to', () => {
    expect(line({ title: 'Rego 2027', folder: 'Car', doc_type: 'vehicle', tags: ['rego', 'car'], expiry_date: '2027-03-01' })).toBe(
      'Rename "IMG 1" to "Rego 2027", move it to Car, file it as Vehicle, tag it rego and car, set its expiry to 2027-03-01',
    );
    expect(line({ folder: '' })).toBe('Move "IMG 1" to the top level');
    expect(line({ expiry_date: null, tags: [] })).toBe('Take the tags off "IMG 1", clear its expiry');
    expect(line({})).toBe('Change "IMG 1"');
  });

  it('names every file', () => {
    expect(describeProposal('update_documents', 'documents', { documents: [{ current_title: 'A', folder: 'Car' }, { current_title: 'B', folder: 'Car' }] })).toBe('Move "A" to Car. Move "B" to Car');
    expect(describeProposal('update_documents', 'documents', {})).toBe('Change files in Documents');
  });

  it('names all that changes on a folder', () => {
    const folder = (args: object) => describeProposal('update_document_folder', 'documents', { folder: 'Medical', ...args });
    expect(folder({ name: 'Health', parent: 'Old / Junk', icon: 'health', colour: 'red' })).toBe('Rename the folder "Medical" to "Health", move it and everything in it to Old / Junk, give it the health picture, make it red');
    expect(folder({ parent: '' })).toBe('Move the folder "Medical" and everything in it to the top level');
    expect(folder({ icon: null, colour: null })).toBe('Give the folder "Medical" its automatic picture, give it its automatic colour');
    expect(folder({})).toBe('Change the folder "Medical" in Documents');
  });
});
