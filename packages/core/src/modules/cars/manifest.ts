import { defineModule } from '../../module-manifest';

// Everything the shared registries know about Cars (HOUP-873): Settings > Modules,
// the section switcher, sync, the Assistant's tools and table reach
// (.docs/modules.md, section 15).
export const carsModule = defineModule({
  id: 'cars',
  label: 'Cars',
  description: 'Each car on one page: its rego and warranty papers, policy, mechanic, care jobs and costs.',
  feeds: 'Files, policies, contacts, care jobs and Costs lines gathered on one page per car',
  startingSets: ['everything'],
  askStarters: ['When is the rego for the car due?'],
  iconId: 'car',
  defaultEnabled: false,
  // Links cost lines, policies, care jobs, files and contacts when those are on (module-features.ts, cars.*).
  enhances: ['costs', 'insurance', 'home-care', 'documents', 'contacts'],
  minSchema: '20261214030000_cars',
  section: {
    label: 'Cars',
    shortLabel: 'Cars',
    basePath: '/cars',
    acceptsShares: false,
    navItems: [{ href: '/cars', label: 'Cars', iconId: 'car', accent: true }],
    hue: '#B8DCFF',
  },
  slots: ['search'],
  tables: {
    cars: { reach: { tools: ['get_cars', 'add_car', 'update_car', 'delete_car'] }, sync: ['cars'] },
  },
  tools: [
    { name: 'get_cars', kind: 'read' },
    { name: 'add_car', kind: 'write' },
    { name: 'update_car', kind: 'write' },
    { name: 'delete_car', kind: 'write' },
    { name: 'assign_to_car', kind: 'write' },
    { name: 'unassign_from_car', kind: 'write' },
  ],
});
