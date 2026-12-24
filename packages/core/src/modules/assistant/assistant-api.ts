// Rooftap Assistant: what /api/assistant/* sends and receives, and one client
// both apps build on (HOUP-443). Each app passes its own `call` (web: a
// same-origin fetch; native: the server origin plus the Supabase session as
// a Bearer token), so the request shapes can't drift between platforms.

import type { ProposalPick } from './proposal-picks';
import type {
  AssistantAccess,
  AssistantSettings,
  ConversationKind,
  MessageChannel,
  ProposalState,
  TrustLevel,
} from './assistant';
import type { UsageSummary } from './assistant-usage';
import type { AiModelChoices } from '../../ai-providers';
import type { ModuleId } from '../../modules';
import {
  HOME_ASSISTANT_SCOPE,
  homeAssistantToolLabel,
  type AssistantScope,
  type HomeAssistantSaveInput,
  type HomeAssistantStatus,
  type HomeAssistantToolInfo,
} from './home-assistant';
import { createAssistantStreamReader, type AssistantStreamEvent } from './assistant-stream';
import { scoutTitle } from '../shopper/shopper-scout';
import { SEND_FEEDBACK_TOOL } from './feedback';
import { REMEMBER_TOOL } from './assistant-prompt';
import type { WebHere } from './web-lookup';
import { focusLink, itemLink, type FocusKind } from './assistant-links';
import { shareInFlight } from '../../share-in-flight';
import { FILE_PHOTO_TOOL, type AssistantPhoto, type AssistantPhotoSlot } from './assistant-photos';
import { formatDate } from '../../locale';
import { DOC_TYPE_META, documentDay } from '../documents/doc-kinds';
import { FOLDER_ICON_LABELS } from '../documents/folder-look';
import type { FolderIcon } from '../documents/folder-glyphs';

export interface AssistantConversation {
  id: string;
  kind: ConversationKind;
  title: string | null;
  pinned: boolean;
  last_active_at: string;
  closes_at: string | null;
  /** Proposals in this conversation waiting for an OK. */
  pending: number;
  /** Something happened here since this person last read it. Missing from servers before assistant_reads. */
  unread?: boolean;
  /** Archived by its owner: out of the lists, under "Archived". Missing from servers before archiving. */
  archived?: boolean;
  /** The module whose helper this chat is (module-helpers.ts); null or missing for a plain chat. */
  helper?: string | null;
}

export interface ProposalItem {
  tool: string;
  module: AssistantScope;
  args: Record<string, unknown>;
  /** One line for the card, e.g. `Add "Milk" to Groceries`. */
  summary: string;
  /** What the change did once approved: the items it added or changed, so the card opens them. Missing before it ran, and from older servers. */
  changes?: AssistantChange[];
}

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  /** Who wrote it, for user messages in the household thread. */
  author: string | null;
  /** Written by the person viewing it. Older servers leave it out: every user message was theirs. */
  mine?: boolean;
  channel: MessageChannel;
  created_at: string;
  proposal: { items: ProposalItem[]; state: ProposalState } | null;
  /** Spend for this reply in micro-dollars, when known. */
  cost_micros: number | null;
  /** Photos sent with a person's message. Missing from servers before chat photos. */
  photos?: AssistantPhoto[];
  /** Changes this reply made without asking (trust Act), shown as the items' own rows. Missing from servers before inline changes. */
  changes?: AssistantChange[];
  /** Items a reply shows as their live rows (the show_items tool), in titled groups. Missing from servers before it. */
  shown?: AssistantShown[];
  /** The line saying what an approved card did ("Done: ..."). An app can leave it out when the card above shows each item. */
  outcome?: boolean;
}

/** Every change of a reply, numbered as Undo counts them: the ones it made itself, then those of each approved item. */
export function messageChanges(message: { changes?: AssistantChange[]; proposal?: { items?: { changes?: AssistantChange[] }[] } | null }): AssistantChange[] {
  return [...(message.changes ?? []), ...(message.proposal?.items ?? []).flatMap((i) => i.changes ?? [])];
}

/** The tool a reply uses to show household items as their live rows under it. */
export const SHOW_ITEMS_TOOL = 'show_items';

/** The tool a reply uses to offer things not there yet as rows the person can add. */
export const SUGGEST_ITEMS_TOOL = 'suggest_items';

/**
 * One titled group of items a reply shows, e.g. "Dairy" with three grocery
 * ids, or (suggest_items) things to add that are not there yet.
 */
export interface AssistantShown {
  title: string;
  module: AssistantScope;
  ids: string[];
  /** Things to add, each one tap away (suggest_items); `ids` is then empty. */
  suggest?: AssistantSuggestion[];
}

/** Something a reply offers to add (a grocery item not on the list yet). */
export interface AssistantSuggestion {
  name: string;
  /** Why, in a few words ("for Tuesday's curry"). */
  note?: string | null;
  quantity?: number | null;
  unit?: string | null;
}

/** One change a reply made: which item, so the app can show its live row. */
export interface AssistantChange {
  tool: string;
  module: AssistantScope;
  verb: 'added' | 'changed' | 'removed';
  /** The changed item's id, when the tool said it; null shows the summary line instead of a row. */
  id: string | null;
  /** One line for when there is no row to show, e.g. `Add "Milk" to Groceries`. */
  summary: string;
  /** The app route that opens the item (the tool result's `link`), e.g. `/tasks?focus=<id>`. Missing from older replies: the app falls back to the module. */
  href?: string | null;
  /** The item was there already and nothing about it changed: said so, and never taken off by Undo. */
  already?: boolean;
  /** The opposite change, for tools Undo can take back (changeUndo); kept on the stored reply, run only by the server. */
  undo?: { tool: string; args: Record<string, unknown> } | null;
  /** Set once Undo took this change back. */
  undone?: boolean;
}

/**
 * The tool and arguments that take a change back: an item a tool added is
 * removed by the module's own delete tool (only with the id the tool
 * returned, never one from the arguments), and a link is taken off by its
 * unlink tool with the same arguments. A grocery that was there before goes
 * back to what it was (groceryOutcome). Other changes have no Undo yet, so the
 * person asks for the opposite change. The server runs it only from a
 * person's own stored reply (POST /api/assistant/messages/<id>/undo).
 */
const UNDO_DELETE: Record<string, string> = {
  create_task: 'delete_task:task_id',
  create_cost_item: 'delete_cost_item:cost_item_id',
  create_event: 'delete_event:event_id',
  create_grocery_item: 'delete_grocery_item:grocery_item_id',
};
const UNDO_LINK: Record<string, string> = { link_document: 'unlink_document', link_contact: 'unlink_contact' };

/**
 * A tool that answers each item with its own `undo`: what the item held before
 * and what the tool wrote. They come from the server's rows, never from the
 * model's arguments, and Undo runs the tool's own way back with them (the
 * server's HouseholdTool.undo), which the model can't call.
 */
const UNDO_OWN: ReadonlySet<string> = new Set(['update_documents']);

/** Every tool an Undo may run, for the server's check. */
export const UNDO_TOOLS: ReadonlySet<string> = new Set([
  ...UNDO_OWN,
  ...Object.values(UNDO_DELETE).map((v) => v.split(':')[0]),
  ...Object.values(UNDO_LINK),
  'update_grocery_item',
]);

export function changeUndo(tool: string, args: Record<string, unknown>, returnedId: string | null, own?: unknown): AssistantChange['undo'] {
  if (UNDO_OWN.has(tool)) return own && typeof own === 'object' ? { tool, args: own as Record<string, unknown> } : null;
  const del = UNDO_DELETE[tool];
  if (del) {
    if (!returnedId) return null;
    const [name, key] = del.split(':');
    return { tool: name, args: { [key]: returnedId } };
  }
  const unlink = UNDO_LINK[tool];
  return unlink ? { tool: unlink, args: { ...args } } : null;
}

/**
 * What became of one item a tool says it added. Groceries keeps every item, so
 * an "add" can find it there: untouched (`already`), or changed, with what it
 * was (`was`) for Undo to put back. Only an item that is really new is ever
 * deleted by Undo; one whose old state the server did not say has no Undo.
 */
function itemChange(
  tool: string,
  args: Record<string, unknown>,
  id: string | null,
  result: Record<string, unknown> | null,
): Pick<AssistantChange, 'verb'> & Partial<Pick<AssistantChange, 'already' | 'undo'>> {
  const verb = changeVerb(tool);
  const outcome = result?.outcome;
  if (result?.already_linked) return { verb };
  if (outcome === 'already_needed' || outcome === 'already_there') return { verb, already: true };
  if (outcome === 'back_on_list' || outcome === 'updated') {
    const was = result?.was;
    const undo = id && was && typeof was === 'object' ? { tool: 'update_grocery_item', args: { grocery_item_id: id, ...was } } : null;
    return { verb: outcome === 'updated' ? 'changed' : verb, ...(undo ? { undo } : {}) };
  }
  // A recipe's ingredients are groceries, taken off like any added one.
  const undo = changeUndo(tool === 'add_recipe_to_groceries' && outcome === 'added' ? 'create_grocery_item' : tool, args, id, result?.undo);
  return { verb, ...(undo ? { undo } : {}) };
}

/** Whether a tool adds, changes or removes, from its name. */
export function changeVerb(tool: string): AssistantChange['verb'] {
  if (/^(create|add|save|watch|make)_/.test(tool)) return 'added';
  if (/^delete_|^remove_/.test(tool)) return 'removed';
  return 'changed';
}

/**
 * Where each write tool's item opens when its result names no `link`: the
 * section scrolled to the item (focusLink). Tools whose items have their own
 * page (recipes, checklists, watches) put `link` in the result instead.
 */
const TOOL_FOCUS: Record<string, FocusKind> = {
  create_task: 'task',
  update_task: 'task',
  complete_task: 'task',
  create_grocery_item: 'grocery',
  update_grocery_item: 'grocery',
  create_cost_item: 'cost',
  update_cost_item: 'cost',
  make_cost_from_payment: 'cost',
  create_event: 'event',
  update_event: 'event',
  add_care_job: 'care',
  update_care_job: 'care',
  create_setup_item: 'setup',
  update_setup_item: 'setup',
  add_occasion: 'occasion',
  add_reward_perk: 'perk',
};

/** Where a tool's item opens when its result doesn't say: a section route, or null. */
function defaultRoute(tool: string, module: AssistantScope, args: Record<string, unknown>, id: string | null): string | null {
  const kind = TOOL_FOCUS[tool];
  if (kind && id) return focusLink(kind, id);
  if ((tool === 'add_insurance_policy' || tool === 'update_insurance_policy' || tool === 'log_insurance_quote') && id) {
    return `/insurance?policy=${encodeURIComponent(id)}`;
  }
  if (tool === 'set_meal') return '/recipes?tab=week';
  if (tool === 'start_timer' && typeof args.recipe_id === 'string') return itemLink('recipe', args.recipe_id);
  if (module === 'bins') return '/bins';
  return null;
}

/** An app route a tool result names, or null. Only in-app paths count. */
function appRoute(value: unknown): string | null {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? value : null;
}

/**
 * The change a write tool made, from its arguments and result: the item id
 * comes from the result's `id` (creates return the new row) or else an
 * argument ending in `_id`; the route that opens it from the result's `link`.
 */
export function changeFromRun(tool: string, module: AssistantScope, args: Record<string, unknown>, result?: string): AssistantChange {
  return changesFromRun(tool, module, args, result)[0];
}

/**
 * Every item a write tool changed. A tool that adds several at once returns
 * `items: [{id, link, module?}]`, and each becomes its own change, so each shows as
 * its own row; otherwise there is one change, as changeFromRun describes.
 */
export function changesFromRun(tool: string, module: AssistantScope, args: Record<string, unknown>, result?: string): AssistantChange[] {
  let parsed: Record<string, unknown> | null = null;
  try {
    const value = result ? (JSON.parse(result) as unknown) : null;
    if (value && typeof value === 'object' && !Array.isArray(value)) parsed = value as Record<string, unknown>;
  } catch {
    // Not JSON: no id from the result.
  }
  const verb = changeVerb(tool);
  const summary = describeProposal(tool, module, args);
  const many = Array.isArray(parsed?.items)
    ? (parsed.items as unknown[]).filter(
        (it): it is { id: string; link?: unknown; module?: unknown; undo?: unknown } & Record<string, unknown> =>
          !!it && typeof it === 'object' && typeof (it as { id?: unknown }).id === 'string'
      )
    : [];
  // An item can sit in another module than the tool's (a recipe's ingredients go to Groceries).
  if (many.length)
    return many.map((it) => ({
      tool,
      module: typeof it.module === 'string' && it.module ? (it.module as AssistantScope) : module,
      id: it.id,
      summary: (tool === 'update_documents' && documentChangeLine(args, it.id)) || summary,
      href: appRoute(it.link) ?? defaultRoute(tool, module, args, it.id),
      ...itemChange(tool, args, it.id, it),
    }));
  // Every file was already as asked, or the folder was there: nothing changed, so nothing to show or undo.
  if ((UNDO_OWN.has(tool) && Array.isArray(parsed?.items)) || parsed?.already_there) return [];
  const returnedId = typeof parsed?.id === 'string' ? parsed.id : null;
  let id = returnedId;
  if (!id) {
    const key = Object.keys(args).find((k) => k.endsWith('_id') && typeof args[k] === 'string');
    id = key ? (args[key] as string) : null;
  }
  // A removed item has nothing left to open.
  const href = verb === 'removed' ? null : appRoute(parsed?.link) ?? defaultRoute(tool, module, args, id);
  return [{ tool, module, id, summary, href, ...itemChange(tool, args, returnedId, parsed) }];
}

const VERB_LABEL: Record<AssistantChange['verb'], string> = { added: 'Added to', changed: 'Changed in', removed: 'Removed from' };

/** The caption over a reply's changes in one module: "Added to Tasks", "3 added to Groceries", "Already in Groceries". */
export function changeCaption(all: AssistantChange[], moduleLabel: string): string {
  const changes = all.filter((c) => !c.already);
  const already = all.length - changes.length;
  if (already && !changes.length) return already === 1 ? `Already in ${moduleLabel}` : `${already} already in ${moduleLabel}`;
  const verbs = new Set(changes.map((c) => c.verb));
  const verb = changes[0]?.verb ?? 'changed';
  const done =
    verbs.size > 1
      ? `${changes.length} changes in ${moduleLabel}`
      : changes.length === 1
        ? `${VERB_LABEL[verb]} ${moduleLabel}`
        : `${changes.length} ${verb === 'added' ? 'added to' : verb === 'removed' ? 'removed from' : 'changed in'} ${moduleLabel}`;
  return already ? `${done}, ${already} already there` : done;
}

export interface AssistantMemory {
  id: string;
  text: string;
  source: 'agent' | 'manual';
  created_at: string;
  /** Saved in your own chat, so only you see it. Missing from older servers. */
  onlyYou?: boolean;
  /** Whether you may remove it. Missing from older servers, which allow it. */
  canRemove?: boolean;
}

export interface AssistantStatus {
  access: AssistantAccess;
  /** A model is configured on the server (or the household has a key). */
  ready: boolean;
  /** Proposals waiting on this person across their conversations. */
  pending: number;
  /** This month's household spend in cents. */
  spentCents: number;
  isOwner: boolean;
  /** Conversations with something this person hasn't read. Missing from servers before assistant_reads. */
  unread?: number;
  /** The household's model can look at photos, so the composer offers to attach one. Missing from servers before chat photos. */
  photos?: boolean;
}

/** One person's say over "it answered" pushes (assistant_notify_prefs). */
export interface AssistantNotifyPrefs {
  /** A reply that lands after you left sends a push. */
  replies: boolean;
  /** The push shows the reply's text, not just "Rooftap answered". */
  preview: boolean;
}

export interface ChatResponse {
  conversation: AssistantConversation;
  /** The person's message and the reply, as stored. */
  messages: AssistantMessage[];
  /** Budget state after this turn, for a warning line. */
  budget: 'ok' | 'warn' | 'over';
}

/** One person's allowance and what they've spent this month. */
export interface AssistantMemberUsage {
  userId: string;
  name: string;
  /** Monthly allowance in cents; null means no personal limit. */
  budgetCents: number | null;
  readOnly: boolean;
  spentMicros: number;
}

export interface AssistantUsage {
  /** First day of the month shown, e.g. "2026-10-01". */
  month: string;
  summary: UsageSummary;
  /** The household budget, or null for none. */
  budgetCents: number | null;
  warnAtPercent: number;
  /** Plus allowance on Rooftap's key when it applies, in cents. */
  allowanceCents: number | null;
  /** Spend on Rooftap's key this month, which the Plus allowance counts. */
  serverMicros: number;
  members: AssistantMemberUsage[];
  isOwner: boolean;
}

/** Whether this server runs a Telegram bot, and the member's link to it (HOUP-446). */
export interface AssistantTelegramStatus {
  configured: boolean;
  botUsername: string | null;
  linked: { username: string | null; since: string } | null;
}

export interface AssistantTelegramCode {
  code: string;
  expiresAt: string;
  /** A t.me link that opens the bot with the code filled in, when the bot's name is known. */
  link: string | null;
}

/** Stable error codes the apps turn into sheets or lines. */
export type AssistantErrorCode =
  | 'assistant_requires_plus'
  | 'assistant_not_configured'
  | 'assistant_budget_reached'
  | 'assistant_conversation_closed'
  | 'assistant_photos_unsupported';

export class AssistantApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: AssistantErrorCode | null
  ) {
    super(message);
  }
}

export type AssistantCall = <T>(path: string, init?: { method?: string; body?: unknown }) => Promise<T>;

/**
 * POSTs `body` as JSON asking for an event stream, hands each piece of the
 * answer to `onChunk` as it arrives, and resolves with the whole answer.
 * Each app brings its own (web: fetch's body reader; native: XHR progress,
 * since React Native's fetch doesn't stream).
 */
export type AssistantStreamCall = (
  path: string,
  body: unknown,
  onChunk: (text: string) => void
) => Promise<{ status: number; contentType: string | null; text: string }>;

/** The progress events the server sends before its answer. */
export type AssistantProgressEvent = Extract<AssistantStreamEvent, { type: 'step' | 'status' | 'text' }>;

/**
 * One chat turn over a stream. A server that streams sends progress, then
 * `done` or `error`; one that predates streaming answers with plain JSON,
 * which is read as before.
 */
async function sendStreamed(stream: AssistantStreamCall, body: unknown, onEvent: (event: AssistantProgressEvent) => void): Promise<ChatResponse> {
  let done: ChatResponse | null = null;
  let failure: Extract<AssistantStreamEvent, { type: 'error' }> | null = null;
  const reader = createAssistantStreamReader((event) => {
    if (event.type === 'done') done = event.response;
    else if (event.type === 'error') failure = event;
    else onEvent(event);
  });
  const res = await stream('/api/assistant/chat', body, (chunk) => reader.push(chunk));
  if (res.contentType?.includes('text/event-stream')) {
    reader.end();
    const failed = failure as Extract<AssistantStreamEvent, { type: 'error' }> | null;
    if (failed) throw new AssistantApiError(failed.error, failed.status, failed.code ?? null);
    if (done) return done;
    throw new AssistantApiError("The reply was cut off on the way. Try again.", 502, null);
  }
  let json: unknown = {};
  try {
    json = JSON.parse(res.text);
  } catch {
    // An empty or non-JSON body: the status says what went wrong.
  }
  if (res.status < 200 || res.status >= 300) throw assistantError(res.status, json);
  return json as ChatResponse;
}

/** How long the last chat send took, end to end, in this app session. */
let lastWaitMs: number | null = null;

// The last status and settings this app session read. A chat that opens
// paints its photo button and per-reply cost from them at once (the status is
// read at launch for the unread dot), then refreshes behind. Cleared on
// sign-out with the thread cache.
let lastStatus: AssistantStatus | null = null;
let lastSettings: AssistantSettings | null = null;

export function rememberAssistantStatus(status: AssistantStatus | null): void {
  lastStatus = status;
}

/** The last status read in this app session, or null before the first. */
export function lastAssistantStatus(): AssistantStatus | null {
  return lastStatus;
}

export function rememberAssistantSettings(settings: AssistantSettings | null): void {
  lastSettings = settings;
}

/** The last household Assistant settings read in this app session, or null before the first. */
export function lastAssistantSettings(): AssistantSettings | null {
  return lastSettings;
}

export function forgetAssistantExtras(): void {
  lastStatus = null;
  lastSettings = null;
}

export function createAssistantApi(call: AssistantCall, stream?: AssistantStreamCall) {
  // Several surfaces ask these at the same moment (the unread dot, an open
  // chat, the chats list): callers that overlap share one request. A caller
  // that just wrote (marked a chat read, confirmed a change) asks `fresh`, so
  // it never takes an answer from a request that left before its write.
  const sharedStatus = shareInFlight(async () => {
    const s = await call<AssistantStatus>('/api/assistant/status');
    rememberAssistantStatus(s);
    return s;
  });
  return {
    status: ({ fresh = false }: { fresh?: boolean } = {}) => (fresh ? sharedStatus.fresh() : sharedStatus()),
    conversations: async () => (await call<{ conversations: AssistantConversation[] }>('/api/assistant/conversations')).conversations,
    /** The list, with how many chats are archived (0 from servers before archiving). */
    conversationList: async () => {
      const body = await call<{ conversations: AssistantConversation[]; archived?: number }>('/api/assistant/conversations');
      return { conversations: body.conversations, archived: body.archived ?? 0 };
    },
    /** Only the chats this person archived. */
    archivedConversations: async () =>
      (await call<{ conversations: AssistantConversation[] }>('/api/assistant/conversations?archived=1')).conversations,
    /**
     * A chat's newest messages, or with `before` (a message's created_at) the
     * ones up to it. `more` says older ones are left; servers from before
     * pages never say so.
     */
    messages: (conversationId: string, { before }: { before?: string } = {}) =>
      call<{ conversation: AssistantConversation; messages: AssistantMessage[]; more?: boolean }>(
        `/api/assistant/conversations/${encodeURIComponent(conversationId)}${before ? `?before=${encodeURIComponent(before)}` : ''}`
      ),
    /** `seen`: the app showed a banner for the reply, so no push; it stays unread. */
    markRead: (conversationId: string, opts: { seen?: boolean } = {}) =>
      call<{ ok: true }>(`/api/assistant/conversations/${encodeURIComponent(conversationId)}/read`, {
        method: 'POST',
        body: { seen: opts.seen === true },
      }),
    notifyPrefs: () => call<{ prefs: AssistantNotifyPrefs }>('/api/assistant/notify-prefs'),
    saveNotifyPrefs: (patch: Partial<AssistantNotifyPrefs>) =>
      call<{ prefs: AssistantNotifyPrefs }>('/api/assistant/notify-prefs', { method: 'PUT', body: patch }),
    updateConversation: (conversationId: string, patch: { title?: string; pinned?: boolean; deleted?: boolean; archived?: boolean }) =>
      call<{ ok: true }>(`/api/assistant/conversations/${encodeURIComponent(conversationId)}`, { method: 'PATCH', body: patch }),
    /**
     * Each send carries how long the previous reply took to arrive, so the
     * server log shows the wait as the app saw it. With `onEvent` (and a
     * stream call), the reply shows up as it is written.
     */
    send: async (
      input: {
        text: string;
        conversationId?: string | null;
        kind?: ConversationKind;
        reopen?: boolean;
        /** Asked from cook mode (Recipes v2 R7); older servers ignore it. */
        cook?: { recipeId: string; step: number; deviceId?: string | null };
        /** The route of the screen behind the pop-up chat; older servers ignore it. */
        screen?: string;
        /** Where the device is, for a "near me" ask (looksNearby); older servers ignore it. */
        here?: WebHere;
        /** Uploaded photos (uploadAssistantPhoto paths) for Rooftap to look at. */
        photos?: string[];
        /** A module helper's chat (module-helpers.ts): the server finds or starts this person's chat with it. */
        helper?: string;
        /** This message's id, the same when it is sent again after an error, so it is answered once; older servers ignore it. */
        messageId?: string;
      },
      onEvent?: (event: AssistantProgressEvent) => void
    ) => {
      const started = Date.now();
      const body = lastWaitMs === null ? input : { ...input, lastWaitMs };
      const res =
        stream && onEvent
          ? await sendStreamed(stream, body, onEvent)
          : await call<ChatResponse>('/api/assistant/chat', { method: 'POST', body });
      lastWaitMs = Date.now() - started;
      return res;
    },
    /** A one-time upload slot for a chat photo, under this person's household. */
    photoSlot: (mimeType: string, sizeBytes?: number) =>
      call<AssistantPhotoSlot>('/api/assistant/photos', { method: 'POST', body: sizeBytes ? { mimeType, sizeBytes } : { mimeType } }),
    /**
     * `picks` makes only the kept rows (decision "pick"). A server older than
     * picking answers 400 to it and changes nothing, so a partial pick never
     * turns into "do all".
     */
    decide: (messageId: string, decision: 'confirm' | 'decline', picks?: ProposalPick[]) =>
      call<{ message: AssistantMessage; outcome: AssistantMessage | null }>(
        `/api/assistant/proposals/${encodeURIComponent(messageId)}`,
        { method: 'POST', body: picks ? { decision: 'pick', picks } : { decision } }
      ),
    /**
     * Takes back one change a reply made (its index in the reply's changes),
     * when the change has an Undo. A server from before Undo answers 404.
     */
    undoChange: (messageId: string, index: number) =>
      call<{ change: AssistantChange }>(`/api/assistant/messages/${encodeURIComponent(messageId)}/undo`, { method: 'POST', body: { index } }),
    /** Reports a reply to the server's operator (POST answers 404 on servers from before reports). */
    reportReply: (messageId: string, reason: string) =>
      call<{ ok: true }>(`/api/assistant/messages/${encodeURIComponent(messageId)}/report`, { method: 'POST', body: { reason } }),
    /** `models` is missing on servers older than the AI providers settings; the apps then show free-text model fields. */
    settings: async () => {
      const res = await call<{ settings: AssistantSettings; isOwner: boolean; models?: AiModelChoices }>('/api/assistant/settings');
      rememberAssistantSettings(res.settings);
      return res;
    },
    saveSettings: async (patch: Partial<AssistantSettings>) => {
      const res = await call<{ settings: AssistantSettings }>('/api/assistant/settings', { method: 'PUT', body: patch });
      rememberAssistantSettings(res.settings);
      return res;
    },
    usage: (month?: string) =>
      call<AssistantUsage>(`/api/assistant/usage${month ? `?month=${encodeURIComponent(month)}` : ''}`),
    saveMemberLimit: (userId: string, patch: { monthlyBudgetCents?: number | null; readOnly?: boolean }) =>
      call<{ ok: true }>('/api/assistant/limits', { method: 'PUT', body: { userId, ...patch } }),
    telegramStatus: () => call<AssistantTelegramStatus>('/api/assistant/telegram'),
    telegramLinkCode: () => call<AssistantTelegramCode>('/api/assistant/telegram', { method: 'POST' }),
    telegramUnlink: () => call<{ ok: true }>('/api/assistant/telegram', { method: 'DELETE' }),
    homeAssistant: () => call<HomeAssistantStatus>('/api/assistant/home-assistant'),
    /** Saves the connection; a new URL or token is tried first, and the tools it offers come back. */
    saveHomeAssistant: (input: HomeAssistantSaveInput) =>
      call<{ status: HomeAssistantStatus; tools: HomeAssistantToolInfo[] | null }>('/api/assistant/home-assistant', { method: 'PUT', body: input }),
    /** Connects with the saved token and lists the tools Home Assistant offers. */
    homeAssistantTools: () => call<{ tools: HomeAssistantToolInfo[] }>('/api/assistant/home-assistant', { method: 'POST' }),
    disconnectHomeAssistant: () => call<{ ok: true }>('/api/assistant/home-assistant', { method: 'DELETE' }),
    memories: async () => (await call<{ memories: AssistantMemory[] }>('/api/assistant/memories')).memories,
    addMemory: (text: string) => call<{ memory: AssistantMemory }>('/api/assistant/memories', { method: 'POST', body: { text } }),
    removeMemory: (id: string) => call<{ ok: true }>(`/api/assistant/memories/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  };
}

export type AssistantApi = ReturnType<typeof createAssistantApi>;

/** Reads an error body from /api/assistant into an AssistantApiError. */
export function assistantError(status: number, body: unknown): AssistantApiError {
  const b = (body ?? {}) as { error?: string; code?: string };
  return new AssistantApiError(b.error ?? bareError(status), status, (b.code as AssistantErrorCode) ?? null);
}

/** An error with no message from Rooftap's server: the hosting platform answered instead (a time limit, a deploy, a hiccup). */
function bareError(status: number): string {
  if (status === 504) return "Rooftap took too long to answer. Try again, or ask for less at once.";
  if (status === 502 || status === 503) return `Rooftap's server didn't answer just then (${status}). Try again in a moment.`;
  return `Request failed (${status})`;
}

// ── Proposal summaries ──────────────────────────────────────────────────

const MODULE_NOUN: Partial<Record<ModuleId, string>> = {
  household: 'Tasks',
  calendar: 'Calendar',
  groceries: 'Groceries',
  costs: 'Budget',
  checklists: 'Checklists',
  recipes: 'Recipes',
  meals: 'the meal plan',
  shopper: 'Shopper',
  occasions: 'Occasions',
  rewards: 'Rewards',
  bins: 'Bin night',
  'home-care': 'Home care',
  setup: 'Home Setup',
  documents: 'Documents',
  search: 'Home Search',
  'money-insights': 'Money insights',
};

interface DocumentChangeArgs {
  document_id?: unknown;
  current_title?: unknown;
  title?: unknown;
  doc_type?: unknown;
  tags?: unknown;
  expiry_date?: unknown;
  pinned?: unknown;
  folder?: unknown;
}

/** `Rename "IMG_0912" to "Rego renewal 2027", move it to Car`: one file's part of an update_documents call, with everything it changes. */
function documentLine(d: DocumentChangeArgs): string {
  const now = quoted(d.current_title);
  const parts: string[] = [];
  // The first part names the file, the rest say "it".
  const it = () => (parts.length ? 'it' : now);
  if (typeof d.title === 'string' && d.title.trim() && d.title.trim() !== String(d.current_title ?? '').trim()) parts.push(`rename ${it()} to ${quoted(d.title)}`);
  if (typeof d.folder === 'string') parts.push(`move ${it()} to ${d.folder.trim() || 'the top level'}`);
  if (typeof d.doc_type === 'string') parts.push(`file ${it()} as ${DOC_TYPE_META[d.doc_type]?.label ?? 'another type'}`);
  if (Array.isArray(d.tags)) parts.push(d.tags.length ? `tag ${it()} ${d.tags.map(String).join(' and ')}` : `take the tags off ${it()}`);
  if (typeof d.expiry_date === 'string') parts.push(`set ${parts.length ? 'its expiry' : `the expiry of ${now}`} to ${d.expiry_date}`);
  else if (d.expiry_date === null) parts.push(`clear ${parts.length ? 'its expiry' : `the expiry of ${now}`}`);
  if (typeof d.pinned === 'boolean') parts.push(d.pinned ? `pin ${it()} to the top` : `unpin ${it()}`);
  return sentence(parts, `change ${now}`);
}

/** What a card row says of one file of an update_documents call, next to its name. */
export interface DocumentChangeRow {
  /** The name it will have: the new one, or its own when that stays. */
  name: string;
  /** `IMG_0912, to Car, tagged rego, ends Mar 1, 2027`: the old name when it changes, then all else the call changes. */
  detail: string;
  /** The type it is filed as, when the call says one. */
  docType: string | null;
}

export function documentChangeRow(d: Record<string, unknown>): DocumentChangeRow {
  const { current_title, title, folder, doc_type, tags, expiry_date, pinned } = d as DocumentChangeArgs;
  const old = typeof current_title === 'string' ? current_title.trim() : '';
  const name = (typeof title === 'string' && title.trim()) || old || 'A file';
  const parts: string[] = [];
  if (old && name !== old) parts.push(old);
  if (typeof folder === 'string') parts.push(`to ${folder.trim() || 'the top level'}`);
  const docType = typeof doc_type === 'string' ? doc_type : null;
  if (docType) parts.push(`filed as ${DOC_TYPE_META[docType]?.label ?? 'another type'}`);
  if (Array.isArray(tags)) parts.push(tags.length ? `tagged ${tags.map(String).join(' and ')}` : 'tags off');
  if (typeof expiry_date === 'string') parts.push(`ends ${documentDay(expiry_date)}`);
  else if (expiry_date === null) parts.push('no end date');
  if (typeof pinned === 'boolean') parts.push(pinned ? 'pinned to the top' : 'no longer pinned');
  const line = parts.join(', ') || 'Nothing changes';
  // An old file name keeps its own letters.
  return { name, detail: old && name !== old ? line : line[0].toUpperCase() + line.slice(1), docType };
}

/** `Rename the folder "Medical" to "Health", move it and everything in it to Old`: all that an update_document_folder call changes. */
function folderLine(args: Record<string, unknown>): string {
  const parts: string[] = [];
  const it = () => (parts.length ? 'it' : `the folder ${quoted(args.folder)}`);
  if (typeof args.name === 'string' && args.name.trim()) parts.push(`rename ${it()} to ${quoted(args.name)}`);
  if (typeof args.parent === 'string') parts.push(`move ${it()} and everything in it to ${args.parent.trim() || 'the top level'}`);
  if (args.icon !== undefined) parts.push(`give ${it()} ${args.icon ? `the ${(FOLDER_ICON_LABELS[args.icon as FolderIcon] ?? String(args.icon)).toLowerCase()} picture` : 'its automatic picture'}`);
  if (args.colour !== undefined) parts.push(`${args.colour ? `make ${it()} ${String(args.colour)}` : `give ${it()} its automatic colour`}`);
  return sentence(parts, `change ${it()} in Documents`);
}

const sentence = (parts: string[], none: string) => {
  const line = parts.join(', ') || none;
  return line[0].toUpperCase() + line.slice(1);
};

const documentArgs = (args: Record<string, unknown>): DocumentChangeArgs[] =>
  Array.isArray(args.documents) ? args.documents.filter((d): d is DocumentChangeArgs => !!d && typeof d === 'object') : [];

function documentChangeLine(args: Record<string, unknown>, id: string): string | null {
  const mine = documentArgs(args).find((d) => d.document_id === id);
  return mine ? documentLine(mine) : null;
}

/** Lines for the newer modules' changes (lib/mcp/tools on the server), or null for another tool. */
function moduleProposal(tool: string, args: Record<string, unknown>): string | null {
  switch (tool) {
    case 'add_reward_perk':
      return `Save the perk ${quoted(args.title)} in Rewards`;
    case 'mark_bins_out':
      return args.out === false ? 'Mark the bins as not out yet' : 'Mark the bins as out';
    case 'change_bin_collection':
      return args.moved_to ? 'Move a bin collection to another day' : 'Mark a bin collection as cancelled';
    case 'add_care_job':
      return typeof args.title === 'string' && args.title.trim() ? `Add ${quoted(args.title)} to Home care` : 'Add a job to Home care';
    case 'update_care_job': {
      const action = { done: 'Mark a Home care job done', skip: 'Skip a Home care job this time', snooze: 'Snooze a Home care job', pause: 'Pause a Home care job', resume: 'Resume a Home care job', hide: 'Hide a Home care job' }[String(args.action)];
      return action ?? 'Change a Home care job';
    }
    case 'watch_item':
      return `Watch the price of ${quoted(args.title)} in Shopper`;
    case 'update_watch_item':
      if (args.remove === true) return 'Take an item off the Shopper watchlist';
      return args.status === 'bought' ? 'Mark a watchlist item as bought' : 'Change an item on the Shopper watchlist';
    case 'create_checklist':
      return typeof args.title === 'string' && args.title.trim() ? `Start the checklist ${quoted(args.title)}` : 'Start a checklist from a template';
    case 'save_recipe':
      return `Save the recipe ${quoted(args.title)}`;
    case 'update_documents': {
      // Every file is named: this line is what the person says yes to.
      const lines = documentArgs(args).map(documentLine);
      return lines.length ? lines.join('. ') : 'Change files in Documents';
    }
    case 'create_document_folder':
      return `Make the folder ${quoted(args.folder)} in Documents`;
    case 'update_document_folder':
      return folderLine(args);
    case FILE_PHOTO_TOOL:
      return typeof args.title === 'string' && args.title.trim() ? `File the photo as ${quoted(args.title)} in Documents` : 'File the photo in Documents';
    case 'update_setup_item':
      if (args.status === 'installed') return 'Mark a Home Setup item as got';
      return args.status === 'needed' ? 'Put a Home Setup item back on the list' : 'Change an item in Home Setup';
    default:
      return null;
  }
}

/** "Thursday 30 Oct" for a YYYY-MM-DD night. */
function mealNightName(dateISO: string): string {
  const [y, m, d] = dateISO.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return `${formatDate(date, { weekday: 'long' })} ${d} ${formatDate(date, { month: 'short' })}`;
}

function quoted(value: unknown): string {
  return typeof value === 'string' && value.trim() ? `"${value.trim()}"` : 'an item';
}

function bankProposal(tool: string, args: Record<string, unknown>): string | null {
  if (tool === 'make_cost_from_payment') {
    return `Make a cost line${typeof args.name === 'string' && args.name.trim() ? ` ${quoted(args.name)}` : ''} from a bank payment`;
  }
  if (tool === 'set_bank_link_rule') {
    return typeof args.match === 'string' && args.match.trim()
      ? `File bank payments matching ${quoted(args.match)} under a cost line`
      : 'Stop filing bank payments under a cost line';
  }
  if (tool === 'merge_cost_lines') return 'Merge two cost lines into one';
  if (tool !== 'update_bank_payment') return null;
  if (typeof args.cost_item_id === 'string') return 'File a bank payment under a cost line';
  if (args.cost_item_id === null) return 'Give a bank payment back to the link rules';
  if (args.hidden === true) return 'Hide a bank payment from spending';
  if (args.hidden === false) return 'Count a bank payment in spending again';
  return 'Add a note to a bank payment';
}

/**
 * One plain line for a proposed change, from the tool and its arguments.
 * Ids aren't shown (the model's reply names the item); unknown tools fall
 * back to a generic line so a new tool never breaks the card.
 */
export function describeProposal(tool: string, module: AssistantScope, args: Record<string, unknown>): string {
  const where = (module !== HOME_ASSISTANT_SCOPE && MODULE_NOUN[module]) || 'the app';
  const name = args.title ?? args.name;
  if (module === HOME_ASSISTANT_SCOPE) {
    const target = args.name ?? args.area ?? args.floor;
    return `${homeAssistantToolLabel(tool)}${typeof target === 'string' && target.trim() ? ` ${quoted(target)}` : ''} in Home Assistant`;
  }
  // The whole message, so the person sees exactly what leaves the household.
  if (tool === SEND_FEEDBACK_TOOL) return `Send this to the Rooftap team: ${quoted(args.message)}`;
  if (tool === REMEMBER_TOOL) return `Remember for later chats: ${quoted(args.fact)}`;
  if (tool === 'start_scout') return `Ask Scout to find ${quoted(typeof args.text === 'string' ? scoutTitle({ text: args.text }) : null)}`;
  const specific = bankProposal(tool, args) ?? moduleProposal(tool, args);
  if (specific) return specific;
  if (tool === 'add_recipe_to_groceries') return "Add a recipe's ingredients to Groceries";
  if (tool === 'start_timer') {
    const minutes = typeof args.minutes === 'number' && args.minutes > 0 ? ` for ${Math.round(args.minutes)} min` : '';
    return `Start a cooking timer${typeof args.label === 'string' && args.label.trim() ? ` ${quoted(args.label)}` : ''}${minutes}`;
  }
  if (tool === 'set_meal') {
    const night = typeof args.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.date) ? ` for ${mealNightName(args.date)}` : '';
    if (args.clear === true) return `Clear the dinner${night} on the meal plan`;
    if (typeof args.remove_recipe_id === 'string' && !args.recipe_id) return `Take a dish off the dinner${night} on the meal plan`;
    if (args.add === true) return `Add a dish to the dinner${night} on the meal plan`;
    if (typeof args.label === 'string' && args.label.trim() && !args.recipe_id) return `Put ${quoted(args.label)}${night} on the meal plan`;
    return `Plan a dinner${night} on the meal plan`;
  }
  if (tool === 'add_gift_ideas' || tool === 'add_wishlist_items') {
    const list = Array.isArray(args.ideas) ? args.ideas : Array.isArray(args.items) ? args.items : [];
    const first = list[0] as { title?: unknown } | undefined;
    const what = list.length === 1 ? quoted(first?.title) : `${list.length} things`;
    return tool === 'add_gift_ideas' ? `Add ${what} as gift ideas in Occasions` : `Add ${what} to your wishlist`;
  }
  if (tool === 'add_occasion') return typeof args.title === 'string' && args.title.trim() ? `Add ${quoted(args.title)} to Occasions` : 'Add an occasion to Occasions';
  if (tool === 'add_checklist_item') return `Add ${quoted(args.label)} to a checklist`;
  if (tool === 'check_checklist_item') return args.done === false ? 'Untick a checklist item' : 'Tick a checklist item';
  if (tool.startsWith('create_')) return module === 'groceries' ? `Add ${quoted(name)} to Groceries` : `Add ${quoted(name)} to ${where}`;
  if (tool === 'complete_task') return args.done === false ? 'Mark a task not done' : 'Mark a task done';
  if (tool.startsWith('update_')) return name ? `Change ${quoted(name)} in ${where}` : `Change an item in ${where}`;
  if (tool.startsWith('delete_')) return `Remove an item from ${where}`;
  return `Make a change in ${where}`;
}

/**
 * What Rooftap is doing while a step's tools run, for the line under the
 * reply being written: "Checking Groceries and Calendar" for lookups, the
 * change itself (as its proposal card would say) for a change.
 */
export function toolStatus(all: { tool: string; module: AssistantScope; lookup?: boolean; args: Record<string, unknown> }[]): string | null {
  // Showing rows is laying out the answer, not a lookup.
  const calls = all.filter((c) => c.tool !== SHOW_ITEMS_TOOL && c.tool !== SUGGEST_ITEMS_TOOL);
  if (calls.length === 0) return all.length ? 'Laying out the items' : null;
  const change = calls.find((c) => !c.lookup);
  if (change) {
    const more = calls.filter((c) => !c.lookup).length - 1;
    return `${describeProposal(change.tool, change.module, change.args)}${more > 0 ? ` and ${more} more` : ''}`;
  }
  const places = [
    ...new Set(calls.map((c) => (c.module === HOME_ASSISTANT_SCOPE ? 'Home Assistant' : MODULE_NOUN[c.module as ModuleId] ?? 'the app'))),
  ];
  if (places.length === 0) return null;
  const list = places.length === 1 ? places[0] : `${places.slice(0, -1).join(', ')} and ${places[places.length - 1]}`;
  return `Checking ${list}`;
}

/** The trust options in the order Settings shows them, with their short labels. */
export const TRUST_OPTIONS: { value: TrustLevel; label: string }[] = [
  { value: 'read', label: 'Read' },
  { value: 'ask', label: 'Ask' },
  { value: 'act', label: 'Act' },
];
