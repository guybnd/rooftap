import { defineModule } from '../../module-manifest';

// Everything the shared registries know about Insurance: Settings > Modules,
// the section switcher, sync, the Assistant's tools and table reach
// (.docs/modules.md, section 15).
export const insuranceModule = defineModule({
  id: 'insurance',
  label: 'Insurance',
  description: 'Every policy in one place, when each one renews, and what to check before you do.',
  feeds: 'Premiums into Costs, renewal reminders on Tasks',
  startingSets: ['everything'],
  askStarters: ['When does our car insurance renew?'],
  iconId: 'shield',
  defaultEnabled: false,
  // Writes a Costs line and a reminder task when those are on (insurance.costs, insurance.reminders).
  enhances: ['costs', 'household'],
  minSchema: '20261129150600_insurance',
  section: {
    label: 'Insurance',
    shortLabel: 'Insurance',
    basePath: '/insurance',
    acceptsShares: false,
    navItems: [{ href: '/insurance', label: 'Insurance', iconId: 'shield', accent: true }],
    hue: '#3A8FB5',
  },
  slots: ['search'],
  tables: {
    insurance_policies: {
      reach: { tools: ['get_insurance_policies', 'add_insurance_policy', 'update_insurance_policy', 'log_insurance_quote'] },
      sync: ['insurance'],
    },
    insurance_policy_comments: { reach: { tools: ['get_insurance_policies', 'add_update'] } },
  },
  reminders: [
    // The database writes these (20261129150600_insurance.sql).
    { kind: 'insurance', prefix: 'insurance-renewal', href: '/insurance', itemParam: 'policy', feedLabel: 'Insurance' },
  ],
  tools: [
    { name: 'get_insurance_policies', kind: 'read', outside: 'names' },
    { name: 'add_insurance_policy', kind: 'write' },
    { name: 'update_insurance_policy', kind: 'write' },
    { name: 'log_insurance_quote', kind: 'write' },
  ],
});
