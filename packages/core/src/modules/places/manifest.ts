import { defineModule } from '../../module-manifest';

// Everything the shared registries know about Places (HOUP-836): Settings > Modules,
// the section switcher, sync, the Assistant's tools and table reach
// (.docs/modules.md, section 15).
export const placesModule = defineModule({
  id: 'places',
  label: 'Places',
  description: 'Flats and houses you pay for or are paid for, with rent, lease, tenants and costs in one page.',
  feeds: 'Costs lines, policies, files, contacts and to-dos gathered on one page per place',
  startingSets: ['everything'],
  askStarters: ['Did the rent for the flat come in this month?'],
  iconId: 'house',
  defaultEnabled: false,
  // Links cost lines, policies, to-dos, files and contacts when those are on (module-features.ts, places.*).
  enhances: ['costs', 'insurance', 'household', 'documents', 'contacts'],
  minSchema: '20261211180000_places',
  section: {
    label: 'Places',
    shortLabel: 'Places',
    basePath: '/places',
    acceptsShares: false,
    navItems: [{ href: '/places', label: 'Places', iconId: 'house', accent: true }],
    hue: '#E0559A',
  },
  slots: ['search'],
  tables: {
    places: { reach: { tools: ['get_places', 'add_place', 'update_place', 'delete_place'] }, sync: ['places'] },
    // Shared with Cars (HOUP-873): a car's links sync when Cars is on, even with Places off.
    asset_links: { reach: { tools: ['get_places', 'assign_to_place', 'unassign_from_place', 'get_cars', 'assign_to_car', 'unassign_from_car'] }, sync: ['places', 'cars'] },
    place_rent_months: { reach: { tools: ['get_places', 'log_rent'] }, sync: ['places'] },
  },
  tools: [
    { name: 'get_places', kind: 'read' },
    { name: 'add_place', kind: 'write' },
    { name: 'update_place', kind: 'write' },
    { name: 'delete_place', kind: 'write' },
    { name: 'assign_to_place', kind: 'write' },
    { name: 'unassign_from_place', kind: 'write' },
    { name: 'log_rent', kind: 'write' },
  ],
});
