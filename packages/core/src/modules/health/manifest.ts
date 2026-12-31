import { defineModule } from '../../module-manifest';

// Everything the shared registries know about Health: Settings > Modules,
// the section switcher, sync, the Assistant's tools and table reach
// (.docs/modules.md, section 15).
export const healthModule = defineModule({
  id: 'health',
  label: 'Health',
  description: 'Checkups for you and your family, with reminders, referrals and results in one place.',
  feeds: 'Checkup reminders on Home and the Calendar',
  startingSets: ['everything'],
  askStarters: ['When was my last blood test?'],
  iconId: 'heart-pulse',
  defaultEnabled: false,
  enhances: ['household', 'calendar', 'documents', 'contacts'],
  minSchema: '20261231004600_health',
  section: {
    label: 'Health',
    shortLabel: 'Health',
    basePath: '/health',
    acceptsShares: false,
    navItems: [{ href: '/health', label: 'Health', iconId: 'heart-pulse', accent: true }],
    hue: '#FF7A9C',
  },
  slots: ['calendar', 'home-agenda', 'search'],
  settings: ['health-activity'],
  tables: {
    // The person's own body data: the Assistant has no access.
    health_workouts: { reach: { none: "The person's own body data, which only they see." }, sync: ['health'], minSchema: '20261231030000_health_activity' },
    health_days: { reach: { none: "The person's own body data, which only they see." }, sync: ['health'], minSchema: '20261231030000_health_activity' },
    health_checks: { reach: { tools: ['get_health_checks', 'add_health_check', 'update_health_check'] }, sync: ['health'] },
  },
  reminders: [
    // The database writes these (20261231004600_health.sql).
    { kind: 'health', prefix: 'health-reminder', href: '/health', itemParam: 'open', aboutSub: 'book', section: 'health', feedLabel: 'Health' },
  ],
  tools: [
    { name: 'get_health_checks', kind: 'read' },
    { name: 'add_health_check', kind: 'write' },
    { name: 'update_health_check', kind: 'write' },
  ],
});
