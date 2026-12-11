import { defineModule } from '../../module-manifest';

// Everything the shared registries know about Contacts (HOUP-839): Settings >
// Modules, the section switcher, sync, the Assistant's tools and table reach
// (.docs/modules.md, section 15).
export const contactsModule = defineModule({
  id: 'contacts',
  label: 'Contacts',
  description: 'Brokers, agents and providers, with their phone and email, linked from policies and to-dos.',
  feeds: 'A Contact row on to-dos and policies',
  startingSets: ['everything'],
  askStarters: ['What is our insurance broker\'s number?'],
  iconId: 'contact',
  defaultEnabled: false,
  // Links to to-dos and policies when those are on (contacts.tasks, contacts.insurance).
  enhances: ['household', 'insurance'],
  minSchema: '20261211120000_contacts',
  section: {
    label: 'Contacts',
    shortLabel: 'Contacts',
    basePath: '/contacts',
    acceptsShares: false,
    navItems: [{ href: '/contacts', label: 'Contacts', iconId: 'contact', accent: true }],
    hue: '#7F5AF0',
  },
  slots: ['search'],
  tables: {
    contacts: {
      reach: { tools: ['get_contacts', 'add_contact', 'update_contact', 'delete_contact'] },
      sync: ['contacts'],
    },
    contact_links: {
      reach: { tools: ['get_contacts', 'link_contact', 'unlink_contact', 'get_tasks', 'get_insurance_policies'] },
      sync: ['contacts'],
    },
  },
  tools: [
    { name: 'get_contacts', kind: 'read' },
    { name: 'add_contact', kind: 'write' },
    { name: 'update_contact', kind: 'write' },
    { name: 'delete_contact', kind: 'write' },
    { name: 'link_contact', kind: 'write' },
    { name: 'unlink_contact', kind: 'write' },
  ],
});
