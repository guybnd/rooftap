// What the web and phone screens of Settings share: labels, options, tones, prop
// types and small helpers. One copy, so a change lands on both
// (apps/web/src/lib/twin-code.test.ts keeps it so).
import type { Agent, ApartmentAgent } from './types';
import { AI_CATALOG } from './ai-providers';
import type { TestResult } from './key-validation';
import type { StartingSetId } from './first-run';
import type { BankShareMode } from './modules/costs/up-bank';

export interface AgentFilterProps {
  agents: Agent[];
  apartmentAgents: ApartmentAgent[];
  value: string[];
  onChange: (ids: string[]) => void;
}

export interface AgentSelectorProps {
  value: string | null;
  onChange: (agentId: string | null) => void;
}

// The AI providers panel owns the AI keys on servers that have it.
export const AI_KEY_NAMES = new Set(Object.values(AI_CATALOG).map((p) => p.keyName));

export const KEY_TEST_LABEL: Record<Exclude<TestResult['status'], 'unsupported'>, string> = {
  valid: 'Valid',
  invalid: 'Invalid',
  'no-credit': 'No credit',
  unreachable: 'Unreachable',
};

export const HOME_ASSISTANT_HELP =
  'In Home Assistant, add the Model Context Protocol Server integration, then make a long-lived access token on your profile page. The assistant sees what you expose to Assist.';

export type HelperShare = 'me' | 'home';

export const HELPER_SHARE_OPTIONS: { value: HelperShare; label: string }[] = [
  { value: 'me', label: 'Just me' },
  { value: 'home', label: 'Household' },
];

export const SPENDING_METER_CLASS = { ok: 'bg-success', warn: 'bg-warning', over: 'bg-destructive' } as const;

export function budgetCentsText(cents: number | null): string {
  return cents === null ? '' : (cents / 100).toFixed(2);
}

export const BANK_IMPORT_OLD_SERVER = 'Your Rooftap server needs an update before it can import bank statements.';

export const AUTO_COSTS_HELP =
  'Each payee in your joint accounts gets a cost line, and new payments land on it. Move a line to another category and later payments follow it.';

export type HouseholdDaysColumn = 'reminder_lead_days' | 'tasks_upcoming_days';

export interface McpConnection {
  id: string;
  clientName: string;
  createdAt: string;
  lastUsedAt: string | null;
  /** Marked on the consent screen as heard by the whole household. Absent from older servers. */
  sharedDevice?: boolean;
}

/** Short names on the set control; the full ones are in core STARTING_SETS. */
export const STARTING_SET_LABELS: Record<StartingSetId, string> = { everyday: 'Everyday', moving: 'Moving', everything: 'Everything' };

/** The section whose tile a First week step wears on Ready. */
export function firstStepSection(id: string): string {
  return id === 'dinner' ? 'meals' : id === 'bill' ? 'costs' : 'home';
}

export type ModuleRowDetail = Readonly<Record<string, unknown>> | undefined;

export interface MultiAgentSelectorProps {
  value: string[];
  onChange: (agentIds: string[]) => void;
}

export interface PatStatus {
  id: string;
  label: string;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
  expired: boolean;
}

export type PatState = { state: 'checking' } | { state: 'none' } | { state: 'active'; pat: PatStatus };

/** The row's meta: "realestate.com.au", not the whole query URL. */
export function searchHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export const UP_BANK_HELP =
  'Make a personal access token at api.up.com.au and paste it here. Rooftap reads your transactions and never moves money.';

export const UP_BANK_OLD_SERVER = 'Your Rooftap server needs an update before it can connect Up Bank.';

export const UP_BANK_NOT_ALLOWED =
  'Up allows its API for personal use only, so Up Bank works on self-hosted Rooftap servers, where your token stays on your own server.';

export const BANK_SHARE_CHOICES: { mode: BankShareMode; title: string; description: string }[] = [
  { mode: 'joint', title: 'Share joint accounts', description: 'The household sees your 2Up accounts. Your own accounts stay under Mine.' },
  { mode: 'all', title: 'Share everything', description: 'The household sees all your Up accounts.' },
  { mode: 'none', title: 'Keep it to myself', description: 'Only you see your Up money.' },
];

export type CreatedAccount = { email: string; password: string; displayName: string };
