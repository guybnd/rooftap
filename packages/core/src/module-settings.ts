// Module settings, one list per module (.docs/modules.md section 16). Each
// module's settings are defined here once and shown through two doors that
// render the same panels: Settings > <module> as a page, and the module
// screen's More menu, whose last row opens them as a sheet. A setting lives
// in this list and nowhere else, so a screen never grows its own copy.
//
// Panels are named by id. Each app maps every id to its component
// (apps/*/settings-registry.ts, typed against SettingsPanelId so a panel can't
// be missing on one platform).
import { authGateway } from './auth/gateway';
import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js';
import type { ModuleId } from './modules';
import { ALL_MANIFESTS } from './module-manifests';
import type { UserSettings } from './types';

export type SettingsPanelId =
  | 'search-budget'
  | 'search-appointments'
  | 'search-saved'
  | 'search-agents'
  | 'setup-stores'
  | 'task-defaults'
  | 'costs-goal'
  | 'costs-recent'
  | 'costs-subscriptions'
  | 'costs-summaries'
  | 'groceries'
  | 'checklists'
  | 'google-calendar'
  | 'health-activity'
  | 'assistant'
  | 'assistant-helpers'
  | 'assistant-memories'
  | 'assistant-spending'
  | 'assistant-telegram'
  | 'assistant-home-assistant'
  | 'shopper-sources';

/** Each module's settings panels, in the order both doors show them, from each manifest's `settings`. Keyed by module (section) id. */
export const MODULE_SETTINGS: Partial<Record<ModuleId, readonly SettingsPanelId[]>> = Object.fromEntries(
  ALL_MANIFESTS.flatMap((m) => (m.settings ? [[m.id, m.settings]] : [])),
);

/** A panel that belongs to another module shows only while that module is on. */
const PANEL_MODULE: Partial<Record<SettingsPanelId, ModuleId>> = {
  'google-calendar': 'google-calendar',
};

/** The settings panels a module shows for this household's modules (empty when it has none). */
export function moduleSettingsPanels(id: string, enabled: ReadonlySet<string>): SettingsPanelId[] {
  return (MODULE_SETTINGS[id as ModuleId] ?? []).filter((panel) => {
    const owner = PANEL_MODULE[panel];
    return !owner || enabled.has(owner);
  });
}

/** One tab of a module's settings, with only the panels this household shows. */
export interface ModuleSettingsTab {
  label: string;
  panels: SettingsPanelId[];
}

/**
 * A module's settings as tabs. A module with no `settingsTabs` gets one tab
 * with no label, which both doors show without a tab row. A tab whose panels
 * are all hidden for this household drops out.
 */
export function moduleSettingsTabs(id: string, enabled: ReadonlySet<string>): ModuleSettingsTab[] {
  const shown = moduleSettingsPanels(id, enabled);
  if (shown.length === 0) return [];
  const tabs = ALL_MANIFESTS.find((m) => m.id === id)?.settingsTabs;
  if (!tabs) return [{ label: '', panels: shown }];
  return tabs
    .map((tab) => ({ label: tab.label, panels: tab.panels.filter((panel) => shown.includes(panel)) }))
    .filter((tab) => tab.panels.length > 0);
}

/** True when the module has settings, so its screen's More menu ends with a settings row. */
export function hasModuleSettings(id: string, enabled: ReadonlySet<string>): boolean {
  return moduleSettingsPanels(id, enabled).length > 0;
}

/** The row and sheet title: "Costs settings". */
export function moduleSettingsTitle(label: string): string {
  return `${label} settings`;
}

/** Columns to change in a user_settings row; null clears one. */
export type UserSettingsPatch = { [K in keyof UserSettings]?: UserSettings[K] | null };

/**
 * Saves part of this person's user_settings row: the one place apps write it
 * (HOUP-865, settings gateway; settings-gateway.test.ts). Offline or signed out
 * it does nothing and answers false; callers keep their local value. Pass
 * `userId` when the caller already knows who is signed in, to skip the lookup.
 */
export async function saveUserSettings(
  supabase: SupabaseClient,
  patch: UserSettingsPatch,
  { userId }: { userId?: string | null } = {},
): Promise<boolean> {
  try {
    let id = userId ?? null;
    if (!id) {
      const {
        data: { user },
      } = await authGateway.getUser(supabase);
      id = user?.id ?? null;
    }
    if (!id) return false;
    const { error } = await supabase
      .from('user_settings')
      .upsert({ user_id: id, updated_at: new Date().toISOString(), ...patch }, { onConflict: 'user_id' });
    return !error;
  } catch {
    return false;
  }
}

/**
 * Reads some columns of this person's user_settings row (HOUP-908). Returns
 * the error too, so a caller can fall back when an older server lacks a
 * column.
 */
export async function readUserSettings<T>(
  supabase: SupabaseClient,
  userId: string,
  columns: string,
): Promise<{ data: T | null; error: PostgrestError | null }> {
  const { data, error } = await supabase.from('user_settings').select(columns).eq('user_id', userId).maybeSingle();
  return { data: (data as T | null) ?? null, error };
}
