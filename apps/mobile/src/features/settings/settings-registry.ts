// HOUP-84: native counterpart of apps/web's settings/settings-registry.ts —
// same two-structure shape (global menus + section-keyed panel lists), but
// its own component refs (Decision 4: this stays app-level, NOT
// @homeup/core, since core is guarded lucide/component-free by
// packages/core/scripts/check-import-boundary.mjs and this map holds live
// component refs).
import type { ComponentType } from 'react';
import { CONNECTORS, SETTINGS_TABS, moduleSettingsTabs, type ConnectorPanelId, type ModuleId, type SettingsPanelId, type SettingsTabId } from '@homeup/core';
import { OwnAccountSettings } from './panels/own-account-settings';
import { AppearanceSettings, HapticsSettings, MotionSettings, SoundsSettings } from './panels/appearance-settings';
import { SectionPreferences } from './panels/section-preferences';
import { HomeProfileSettings } from './panels/home-profile-settings';
import { NavigationSettings } from './panels/navigation-settings';
import { ModulesSettings } from './panels/modules-settings';
import { AssistantHelpers, AssistantMemories, AssistantSettings } from './panels/assistant-settings';
import { AssistantSpending } from './panels/assistant-spending';
import { AssistantTelegram } from './panels/assistant-telegram';
import { AssistantHomeAssistant } from './panels/assistant-home-assistant';
import { NotificationKinds, NotificationsSettings, SnoozeSettings } from './panels/notifications-settings';
import { MorningSummarySettings } from './panels/morning-summary-settings';
import { AiProvidersSettings } from './panels/ai-providers-settings';
import { ApiKeysSettings } from './panels/api-keys-settings';
import { FeedbackInbox } from './panels/feedback-inbox';
import { HouseholdAiKeys } from './panels/household-ai-keys';
import { PatSettings } from './panels/pat-settings';
import { McpSettings } from './panels/mcp-settings';
import { GroupManager } from './panels/group-manager';
import { UsersManager } from './panels/users-manager';
import { BudgetSettings } from './panels/budget-settings';
import { AppointmentSettings } from './panels/appointment-settings';
import { SavedSearchesSettings } from './panels/saved-searches-settings';
import { AgentsManager } from './panels/agents-manager';
import { SetupStoresSettings } from './panels/setup-stores-settings';
import { HouseholdSettings } from './panels/household-settings';
import { CostsSettings, CostsRecentSettings, CostsSubscriptionsSettings, CostsSummariesSettings } from './panels/costs-settings';
import { UpBankSettings } from './panels/up-bank-settings';
import { BankImportSettings } from './panels/bank-import-settings';
import { GroceriesSettings } from './panels/groceries-settings';
import { HealthActivitySettings } from './panels/health-activity-settings';
import { ChecklistsSettings } from './panels/checklists-settings';
import { CalendarSetup } from './panels/calendar-setup';
import { AppUpdates, WhatsNewHistory } from './panels/app-updates';
import { SwitchTimesSettings } from './panels/switch-times-settings';
import { MemorySettings } from './panels/memory-settings';
import { CpuProfileSettings } from './panels/cpu-profile-settings';
import { CrashReportsSettings } from './panels/crash-reports-settings';
import { ShopperSettings } from './panels/shopper-settings';
import { DeleteAccountRow, ServerSettings, SignOutRow } from './panels/server-settings';

// Every connector's Settings > Connectors panel by its core id (connectors.ts,
// .docs/connectors.md). The Connectors menu lists them in registry order, and
// each shows only while the module it fills is on (PANEL_MODULE below).
const CONNECTOR_PANELS: Record<ConnectorPanelId, ComponentType> = {
  'up-bank': UpBankSettings,
  'bank-import': BankImportSettings,
};

export interface SettingsTab {
  id: SettingsTabId;
  label: string;
  /** Fold each panel to its header row, one open at a time (HOUP-616). */
  fold: boolean;
  panels: ComponentType[];
}

// HOUP-616: Settings opens on these tabs (ids and labels in core
// settings-layout.ts). Web lists the same panels per tab in
// apps/web/src/app/settings/settings-registry.ts.
// Bot API key and MCP server sit with the other links (Linked), not with
// Appearance under You (cynical review, Dec 5).
const TAB_PANELS: Record<SettingsTabId, Pick<SettingsTab, 'fold' | 'panels'>> = {
  you: {
    fold: true,
    panels: [OwnAccountSettings, AppearanceSettings, MotionSettings, HapticsSettings, SoundsSettings, NotificationsSettings, MorningSummarySettings, NotificationKinds, SnoozeSettings, NavigationSettings, SectionPreferences],
  },
  house: { fold: false, panels: [GroupManager, UsersManager, HomeProfileSettings] },
  tiles: { fold: false, panels: [ModulesSettings] },
  connected: {
    fold: true,
    panels: [...CONNECTORS.map((c) => CONNECTOR_PANELS[c.panel]), HouseholdAiKeys, AiProvidersSettings, ApiKeysSettings, PatSettings, McpSettings, FeedbackInbox, ServerSettings],
  },
  about: { fold: false, panels: [AppUpdates, WhatsNewHistory, SwitchTimesSettings, MemorySettings, CpuProfileSettings, CrashReportsSettings, SignOutRow, DeleteAccountRow] },
};

export const settingsTabs: SettingsTab[] = SETTINGS_TABS.map((meta) => ({ ...meta, ...TAB_PANELS[meta.id] }));

// Every module settings panel by its core id (module-settings.ts). The
// Settings page and the module screen's settings sheet both render
// moduleSettingsTabs() through this map, so a module's settings are listed
// once, in core.
export const SETTINGS_PANELS: Record<SettingsPanelId, ComponentType> = {
  'search-budget': BudgetSettings,
  'search-appointments': AppointmentSettings,
  'search-saved': SavedSearchesSettings,
  'search-agents': AgentsManager,
  'setup-stores': SetupStoresSettings,
  'task-defaults': HouseholdSettings,
  'costs-goal': CostsSettings,
  'costs-recent': CostsRecentSettings,
  'costs-subscriptions': CostsSubscriptionsSettings,
  'costs-summaries': CostsSummariesSettings,
  groceries: GroceriesSettings,
  'health-activity': HealthActivitySettings,
  checklists: ChecklistsSettings,
  'google-calendar': CalendarSetup,
  assistant: AssistantSettings,
  'assistant-helpers': AssistantHelpers,
  'assistant-memories': AssistantMemories,
  'assistant-spending': AssistantSpending,
  'assistant-telegram': AssistantTelegram,
  'assistant-home-assistant': AssistantHomeAssistant,
  'shopper-sources': ShopperSettings,
};

/** One tab of a module's settings, ready to render. */
export interface SettingsTabPanels {
  label: string;
  panels: ComponentType[];
}

/** A module's settings as tabs (core moduleSettingsTabs). One unlabelled tab when the module has no tabs. */
export function moduleSettingsTabComponents(id: string, enabled: ReadonlySet<string>): SettingsTabPanels[] {
  return moduleSettingsTabs(id, enabled).map((tab) => ({ label: tab.label, panels: tab.panels.map((panel) => SETTINGS_PANELS[panel]) }));
}

// Modules (.docs/modules.md): a panel for an integration module shows only
// while that module is on. Every other panel follows its section or menu.
const PANEL_MODULE = new Map<ComponentType, ModuleId>([
  [McpSettings, 'mcp'],
  ...CONNECTORS.map((c): [ComponentType, ModuleId] => [CONNECTOR_PANELS[c.panel], c.module]),
]);

/** The panels to show for this household's modules. */
export function visiblePanels(panels: ComponentType[], enabled: ReadonlySet<string>): ComponentType[] {
  return panels.filter((panel) => {
    const moduleId = PANEL_MODULE.get(panel);
    return !moduleId || enabled.has(moduleId);
  });
}
