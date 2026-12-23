'use client';

// The Costs page around its overview, on web and phone: the household's cost
// lines, the monthly goal, what this person chose to see, the two costs other
// sections suggest, and the add and edit sheet. Each app keeps its layout.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { appToast } from '../../app-toast';
import { useReconnectSync, useStoreHelpers } from '../../data/create-group-store';
import { envRandomUUID, getStoreEnvironment } from '../../data/store-environment';
import { apartments$, costItems$, setupItems$ } from '../../data/stores';
import { useRows } from '../../data/use-rows';
import { pageReady } from '../../data/page-ready';
import { useStoreLoaded } from '../../data/use-store-loaded';
import { feel } from '../../feel';
import { useSheetValue } from '../../hooks/use-sheet-value';
import { memberLabel, type MemberProfiles } from '../../household-people';
import { formatMoney } from '../../money-format';
import { useModules } from '../../modules-store';
import { toISODate } from '../../date-utils';
import { createManualReminder, reminderKey } from '../../reminders';
import type { ScreenPanelsPrefs } from '../../screen-panels';
import type { CostCategory, CostItem } from '../../types';
import { useScreenPanels } from '../../use-screen-panels';
import { useSaveSettings } from '../../use-user-setting';
import type { CostInsightMarks, SubscriptionLine } from '../money-insights/cost-insights';
import { useInsightMarks } from '../money-insights/use-cost-insights';
import { useCostArchive } from './cost-archive';
import { COSTS_PANELS } from './cost-dashboard';
import { newCostLine, rentCostLine, setupCostLine, type NewCostLine } from './cost-form';
import type { CostInsightsCardProps } from './cost-parts';
import { deleteCostReminders } from './cost-reminders';
import { costSectionSuggestions } from './costs';
import { readRecentSpendPrefs } from './recent-spend';
import { useCostItems } from './use-costs-overview';

/** Days until a "Cancel this subscription?" reminder is due. */
const CANCEL_REMINDER_DAYS = 3;

export interface CostsPageInput {
  group: { id: string; chosen_apartment_id?: string | null } | null | undefined;
  currentUserId: string | null;
  memberProfiles: MemberProfiles;
  userSettings:
    | {
        costs_budget_monthly?: number | null;
        costs_hide_section_suggestions?: boolean | null;
        costs_recent_spend?: unknown;
        screen_panels?: ScreenPanelsPrefs | null;
        money_insight_marks?: CostInsightMarks | null;
      }
    | null
    | undefined;
  /** The household and settings are still on their way. */
  loading: boolean;
  /** How long the edit sheet takes to slide away. 0 where sheets close at once. */
  exitMs?: number;
}

/** A cost another section suggests: the chosen home's rent, or what Home setup adds up to. */
export interface CostSuggestion {
  id: 'rent' | 'setup';
  /** The section it comes from, for its tile. */
  sectionId: 'search' | 'setup';
  label: string;
  detail: string;
  addLabel: string;
  add: () => void;
}

export function useCostsPage({ group, currentUserId, memberProfiles, userSettings, loading, exitMs }: CostsPageInput) {
  const groupId = group?.id;
  const modules = useModules();
  const { save: saveSettings } = useSaveSettings();

  const items$ = costItems$(groupId);
  useReconnectSync(items$);
  const { writeRow, patchRow, softDeleteRow } = useStoreHelpers(items$, currentUserId);
  const items = useCostItems(items$);
  const loaded = useStoreLoaded(items$);

  // The rent suggestion needs costs and search, the setup one costs and setup
  // (module-features.ts). Off means its source store is not read at all.
  const suggestRent = modules.feature('costs.suggest-rent');
  const suggestSetup = modules.feature('costs.suggest-setup');
  const homes$ = apartments$(suggestRent ? groupId : undefined);
  useReconnectSync(homes$);
  const homes = useRows(homes$);
  const setupRows = useRows(setupItems$(suggestSetup ? groupId : undefined));
  const setupTotalCents = useMemo(() => setupRows.reduce((sum, i) => sum + (i.est_price ?? 0), 0) * 100, [setupRows]);
  const weekly = homes.find((a) => a.id === group?.chosen_apartment_id)?.rent_per_week;
  const rentWeeklyCents = weekly ? Math.round(weekly * 100) : 0;

  // What the settings say when they arrive. After that, this page's own dismiss counts.
  const [suggestionsHidden, setSuggestionsHidden] = useState(false);
  const hydrated = useRef(false);
  useEffect(() => {
    if (loading || hydrated.current) return;
    hydrated.current = true;
    if (userSettings?.costs_hide_section_suggestions != null) setSuggestionsHidden(userSettings.costs_hide_section_suggestions);
  }, [loading, userSettings]);
  const dismissSuggestions = () => {
    setSuggestionsHidden(true);
    void saveSettings({ costs_hide_section_suggestions: true }).then((saved) => {
      if (!saved) setSuggestionsHidden(false);
    });
  };
  const addLine = (line: NewCostLine) => {
    if (groupId) writeRow(newCostLine(line, { id: envRandomUUID(), groupId, createdBy: currentUserId }));
  };
  const shows = costSectionSuggestions({ items, rentWeeklyCents, setupTotalCents, rentEnabled: suggestRent, setupEnabled: suggestSetup });
  const suggestions: CostSuggestion[] = [];
  if (!suggestionsHidden && shows.rent) {
    suggestions.push({ id: 'rent', sectionId: 'search', label: 'Rent', detail: `${formatMoney(rentWeeklyCents)}/wk · chosen home`, addLabel: 'Add as rent', add: () => addLine(rentCostLine(rentWeeklyCents)) });
  }
  if (!suggestionsHidden && shows.setup) {
    suggestions.push({ id: 'setup', sectionId: 'setup', label: 'Home setup', detail: `${formatMoney(setupTotalCents)} estimated`, addLabel: 'Add as one-off', add: () => addLine(setupCostLine(setupTotalCents)) });
  }

  // What this person hid and the subscriptions they kept, and their panels. On
  // an older server without the column a change lasts until the page closes.
  const savePanels = useCallback((next: ScreenPanelsPrefs) => saveSettings({ screen_panels: next }), [saveSettings]);
  const panels = useScreenPanels('costs', COSTS_PANELS, userSettings?.screen_panels, modules.server('screen-panels') ? savePanels : null);
  const saveMarks = useCallback((marks: CostInsightMarks) => saveSettings({ money_insight_marks: marks }), [saveSettings]);
  const [marks, onMarks] = useInsightMarks(userSettings?.money_insight_marks, modules.server('costs.insight-marks') ? saveMarks : null);
  const insightsOn = modules.isEnabled('money-insights');
  const remindToCancel = useCallback(
    async (sub: SubscriptionLine) => {
      if (!groupId || !sub.item) return;
      const due = new Date();
      due.setDate(due.getDate() + CANCEL_REMINDER_DAYS);
      try {
        await createManualReminder(getStoreEnvironment().supabase, {
          groupId,
          templateKey: reminderKey('cost', sub.item.id, 'cancel'),
          title: `Cancel ${sub.name}?`,
          dueDate: toISODate(due),
          assignedTo: currentUserId,
          notes: 'From Worth a look on Costs.',
        });
        feel('success');
        appToast.success(`Reminder added for ${sub.name}`);
      } catch {
        appToast.error("Couldn't add the reminder.");
      }
    },
    [groupId, currentUserId],
  );
  const insights: Pick<CostInsightsCardProps, 'marks' | 'onMarks' | 'onRemind'> | null = insightsOn
    ? { marks, onMarks, onRemind: modules.feature('insights.reminders') ? remindToCancel : null }
    : null;

  // The add and edit sheet: a cost, or a new one in a category.
  const sheet = useSheetValue<{ item?: CostItem; category?: CostCategory }>({ exitMs });
  const { canArchive, archive: archiveCost, archived } = useCostArchive(items, patchRow);
  const archive = (item: CostItem, away: boolean) => {
    feel(away ? 'remove' : 'success');
    archiveCost(item, away);
  };
  const openItem = (item: CostItem) => sheet.show({ item });

  const [payments, setPayments] = useState(false);

  return {
    ready: !loading && pageReady(loaded, items),
    items,
    /** The monthly goal in cents, set in Costs settings. */
    goalCents: userSettings?.costs_budget_monthly ?? null,
    nameOf: (userId: string) => memberLabel(userId, memberProfiles),
    panels,
    insights,
    canSummarise: insightsOn && modules.isEnabled('assistant'),
    recentPrefs: readRecentSpendPrefs(userSettings?.costs_recent_spend),
    suggestions,
    dismissSuggestions,
    openItem,
    addCost: (category?: CostCategory) => sheet.show({ category }),
    canArchive,
    archive,
    archived,
    setAmount: (item: CostItem, cents: number) => patchRow(item.id, { amount: cents }),
    patchItem: (item: CostItem, patch: Partial<CostItem>) => patchRow(item.id, patch),
    /** "All payments": the bank's payments as a plain list, in place of the overview. */
    payments: { open: payments, show: () => setPayments(true), hide: () => setPayments(false) },
    sheet: {
      open: sheet.open,
      key: sheet.key,
      item: sheet.value?.item,
      category: sheet.value?.category,
      close: () => sheet.hide(),
      save: (saved: CostItem) => {
        writeRow(saved);
        sheet.hide();
      },
      archive: canArchive
        ? (item: CostItem, away: boolean) => {
            archive(item, away);
            sheet.hide();
          }
        : undefined,
      /** Deletes the line. Its reminders go too when the server answers: the line is what matters. */
      remove: (id: string) => {
        const item = items.find((i) => i.id === id);
        if (item) {
          softDeleteRow(id);
          void deleteCostReminders(item, getStoreEnvironment().supabase);
        }
        sheet.hide();
      },
    },
  };
}

export type CostsPage = ReturnType<typeof useCostsPage>;
