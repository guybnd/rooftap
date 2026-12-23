'use client';

// Rooftap Assistant: one conversation's state and actions, shared by every
// surface that shows a thread (the full screen on web and native, and the
// pop-up chat that grows out of the +). Each platform passes its own API
// client, toasts and "can the person see this right now" check.
//
// Threads opened recently stay in memory, so reopening one (from the +, a
// notification or the list) paints at once and refreshes behind, instead of
// a blank screen waiting on the network.

import { looksNearby, type WebHere } from './web-lookup';
import type { ProposalPick } from './proposal-picks';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAwakeInterval } from '../../hooks/use-awake-interval';
import { announceAnswer, setAssistantCounts, type AnsweredElsewhere } from './assistant-answers';
import {
  AssistantApiError,
  forgetAssistantExtras,
  lastAssistantSettings,
  lastAssistantStatus,
  rememberAssistantSettings,
  rememberAssistantStatus,
  type AssistantApi,
  type AssistantConversation,
  type AssistantErrorCode,
  type AssistantMessage,
} from './assistant-api';
import { createDraftPacer, type AssistantDraft } from './assistant-stream';
import { isConversationOpen, wantsAssistantReply, type ConversationKind } from './assistant';
import { deviceKeyValue, envRandomUUID } from '../../data/store-environment';
import { helperShared, isHouseholdThread } from '../../module-helpers';
import { compareStrings } from '../../sort';
import { jsonEqual, keepIfEqual } from '../../stable-value';

interface CachedThread {
  conversation: AssistantConversation;
  messages: AssistantMessage[];
}

const THREAD_CACHE_SIZE = 12;
/** How often an open household thread checks for what other members wrote. */
export const HOUSEHOLD_POLL_MS = 6_000;
const threadCache = new Map<string, CachedThread>();

// The cache is also kept on the device (the app's key-value store), so a
// conversation already read opens at once after the app was closed, from a
// notification or the list, while the network catches up. Only entries
// under a conversation id are kept, never the `household` alias, so another
// account signing in on the same device can't land on this one's threads;
// clearThreadCache() empties it on sign-out.
const DEVICE_KEY = 'rooftap.assistant.threads';
/** Messages kept per thread on the device; the screen refreshes the rest. */
const DEVICE_MESSAGES = 40;
let hydrated = false;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function hydrate(): void {
  const store = deviceKeyValue();
  if (hydrated || !store) return;
  hydrated = true;
  try {
    const raw = store.getItem(DEVICE_KEY);
    const entries = raw ? (JSON.parse(raw) as CachedThread[]) : [];
    for (const entry of entries) {
      if (entry?.conversation?.id && Array.isArray(entry.messages) && !threadCache.has(entry.conversation.id)) {
        threadCache.set(entry.conversation.id, entry);
      }
    }
  } catch {
    // A cache that can't be read is just empty.
  }
}

function saveSoon(): void {
  const store = deviceKeyValue();
  if (!store || saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    const seen = new Set<string>();
    const entries: CachedThread[] = [];
    for (const [key, entry] of threadCache) {
      if (key === 'household' || seen.has(entry.conversation.id)) continue;
      seen.add(entry.conversation.id);
      entries.push({
        conversation: entry.conversation,
        messages: entry.messages.filter((m) => !m.id.startsWith('local-')).slice(-DEVICE_MESSAGES),
      });
    }
    try {
      store.setItem(DEVICE_KEY, JSON.stringify(entries));
    } catch {
      // Full or unavailable storage only costs the instant reopen.
    }
  }, 400);
}

/** Whether two values parsed from JSON hold the same data (core stable-value.ts, one definition for the app). */
export const sameJsonData = jsonEqual;

/** The cache already holds this thread, unchanged, as its newest entry: remembering it again would change nothing. */
function alreadyNewest(keys: string[], conversation: AssistantConversation, messages: AssistantMessage[]): boolean {
  const tail = [...threadCache.keys()].slice(-keys.length);
  if (tail.length !== keys.length || tail.some((k, i) => k !== keys[i])) return false;
  return keys.every((key) => {
    const entry = threadCache.get(key);
    return !!entry && sameJsonData(entry.conversation, conversation) && sameJsonData(entry.messages, messages);
  });
}

/** Keeps a thread for instant reopening, under its id (and `household` for the shared one). */
export function rememberThread(conversation: AssistantConversation, messages: AssistantMessage[]): void {
  hydrate();
  const keys = isHouseholdThread(conversation) ? [conversation.id, 'household'] : [conversation.id];
  // The household poll refetches every few seconds: an unchanged thread skips the device write.
  if (alreadyNewest(keys, conversation, messages)) return;
  const entry = { conversation, messages };
  for (const key of keys) {
    threadCache.delete(key);
    threadCache.set(key, entry);
  }
  while (threadCache.size > THREAD_CACHE_SIZE) threadCache.delete(threadCache.keys().next().value as string);
  saveSoon();
}

export function cachedThread(id: string): CachedThread | null {
  hydrate();
  return threadCache.get(id) ?? null;
}

/**
 * The newest cached chat with a module helper, so hopping to a helper paints
 * its chat at once while the server confirms which one it is.
 */
export function cachedHelperThread(helper: string): CachedThread | null {
  hydrate();
  let best: CachedThread | null = null;
  for (const entry of threadCache.values()) {
    if (entry.conversation.helper !== helper || entry.conversation.archived) continue;
    if (!best || entry.conversation.last_active_at > best.conversation.last_active_at) best = entry;
  }
  return best;
}

export function forgetThread(id: string): void {
  hydrate();
  threadCache.delete(id);
  saveSoon();
}

/** Empties the cache, here and on the device (sign-out, switching servers). */
export function clearThreadCache(): void {
  threadCache.clear();
  forgetAssistantExtras();
  hydrated = true;
  try {
    deviceKeyValue()?.setItem(DEVICE_KEY, '[]');
  } catch {
    // Nothing to clear.
  }
}

/** Recent conversations from the cache, newest first: what the pop-up's chat list shows before the network answers. */
export function cachedConversations(): AssistantConversation[] {
  hydrate();
  const seen = new Map<string, AssistantConversation>();
  for (const entry of threadCache.values()) if (!entry.conversation.archived) seen.set(entry.conversation.id, entry.conversation);
  return [...seen.values()].sort((a, b) => compareStrings(b.last_active_at, a.last_active_at));
}

/** Which conversation: an id, `household`, or `new` (with the kind to start). */
export interface ThreadTarget {
  id: string;
  kind?: ConversationKind;
  /** With `new`: a module helper's chat (module-helpers.ts). It resumes this person's chat with the helper when there is one. */
  helper?: string;
}

/**
 * Where the person is when a reply lands: looking at it, away in another
 * app (the push covers it), or elsewhere in this app (the surface's
 * `onAway` tells them; by default the "Rooftap answered" banner).
 */
export type ThreadPresence = 'here' | 'background' | 'away';

export interface ThreadHost {
  api: AssistantApi;
  presence: () => ThreadPresence;
  onAway?: (answer: AnsweredElsewhere) => void;
  toast: { error: (message: string) => void; message: (message: string) => void };
  /** Cook mode's ask (Recipes v2 R7): the recipe and step on screen, read at each send. */
  cook?: () => { recipeId: string; step: number; deviceId?: string | null } | null;
  /** The pop-up chat: the route of the screen behind it, read at each send. */
  screen?: () => string | null;
  /**
   * Where the device is, asked only when a message reads like a "near me"
   * question (looksNearby). Resolves null when the person says no or the
   * device can't tell; the message then goes without it.
   */
  here?: () => Promise<WebHere | null>;
}

/** A photo attached in the composer: its uploaded path, and the local picture shown while it sends. */
export interface OutgoingPhoto {
  path: string;
  preview?: string | null;
}

/** Shows the message going out at once, with the composer's own pictures of its photos. */
function pendingMessage(text: string, photos: readonly OutgoingPhoto[]): AssistantMessage {
  return {
    id: `local-${Date.now()}`,
    role: 'user',
    content: text,
    author: null,
    mine: true,
    channel: 'app',
    created_at: new Date().toISOString(),
    proposal: null,
    cost_micros: null,
    ...(photos.length ? { photos: photos.map((p) => ({ url: p.preview ?? null })) } : {}),
  };
}

/**
 * The newest messages just read, after the older ones already paged in: a
 * refresh (the household poll) never takes back what Show earlier loaded.
 */
function withEarlier(shown: AssistantMessage[], newest: AssistantMessage[], more: boolean | undefined): AssistantMessage[] {
  const first = newest[0];
  if (!more || !first) return newest;
  const ids = new Set(newest.map((m) => m.id));
  const at = Date.parse(first.created_at);
  return [...shown.filter((m) => !ids.has(m.id) && Date.parse(m.created_at) <= at), ...newest];
}

interface Unsent {
  key: string;
  id: string;
  at: number;
}

/** After this long, the same words are a new ask. */
const SAME_MESSAGE_MS = 15 * 60_000;

/**
 * The id a message goes out with. The one that just failed keeps its id when
 * it is sent again, so the server answers it once: its answer may only have
 * been lost on the way. Not once that answer is on screen.
 */
function outgoingId(unsent: { current: Unsent | null }, message: unknown[], shown: readonly AssistantMessage[]): string {
  const key = JSON.stringify(message);
  const last = unsent.current;
  const at = last ? shown.findIndex((m) => m.id === last.id) : -1;
  const answered = at >= 0 && shown.slice(at + 1).some((m) => m.role === 'assistant');
  if (last && last.key === key && !answered && Date.now() - last.at < SAME_MESSAGE_MS) return last.id;
  const next = { key, id: envRandomUUID(), at: Date.now() };
  unsent.current = next;
  return next.id;
}

function errorText(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

export interface ThreadOptions {
  /**
   * Whether the thread is on show. A surface that mounts its thread hidden
   * (the phone's chat popup, closed) passes false: the household settings
   * and status it only needs for an open chat load on the first open.
   */
  active?: boolean;
}

export function useAssistantThread(target: ThreadTarget, host: ThreadHost, { active = true }: ThreadOptions = {}) {
  const isNew = target.id === 'new';
  // A helper's chat paints from the device at once; the first load still checks it is the right one.
  const cached = isNew ? (target.helper ? cachedHelperThread(target.helper) : null) : cachedThread(target.id);
  const checkHelper = useRef(isNew && !!target.helper);
  const [conversation, setConversation] = useState<AssistantConversation | null>(cached?.conversation ?? null);
  const [messages, setMessages] = useState<AssistantMessage[]>(cached?.messages ?? []);
  // Only a thread with nothing to show yet waits; a cached one refreshes behind.
  const [loading, setLoading] = useState(!isNew && !cached);
  const [sending, setSending] = useState(false);
  // Waiting on Rooftap's answer (the dots); a household message that doesn't tag it just sends.
  const [thinking, setThinking] = useState(false);
  // The reply as it is written (HOUP-509): what Rooftap is doing, then the text so far.
  const [draft, setDraft] = useState<AssistantDraft | null>(null);
  const sendingRef = useRef(false);
  // Older messages are left on the server than the ones here (a very long chat).
  const [moreIn, setMoreIn] = useState<string | null>(null);
  const more = !!conversation && moreIn === conversation.id;
  const loadingEarlier = useRef(false);
  // A message that didn't get through, with its id: sent again, it is the same message.
  const unsent = useRef<Unsent | null>(null);
  const [deciding, setDeciding] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<AssistantErrorCode | null>(null);
  // Why the last load failed (offline, timed out), offered with Try again.
  const [loadError, setLoadError] = useState<string | null>(null);
  // Painted from the last read this app session (the launch status), so the
  // per-reply cost and the photo button show with the chat, not one request later.
  const [showCost, setShowCost] = useState(() => lastAssistantSettings()?.showCostPerReply === true);
  // The household's model can look at photos (older servers never say so).
  const [photos, setPhotos] = useState(() => lastAssistantStatus()?.photos === true);
  // A closed quick ask the person chose to carry on: the next send reopens it.
  const [resumed, setResumed] = useState(false);
  const resumedRef = useRef(false);
  // Once a message here asked about places near the person, follow-ups
  // ("closer ones?") carry the device's position too.
  const nearbyRef = useRef(false);
  const hostRef = useRef(host);
  hostRef.current = host;
  const shownCount = useRef(messages.length);
  shownCount.current = messages.length;
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  /** The chat whose older messages were paged in here. */
  const pagedIn = useRef<string | null>(null);

  const newKind: ConversationKind = target.kind === 'chat' || target.helper ? 'chat' : 'quick';
  const kind: ConversationKind = conversation?.kind ?? (target.id === 'household' ? 'household' : newKind);

  // Called right after a write (opening marks read, a decision clears a
  // proposal), so it asks fresh rather than join a request from before it.
  const refreshUnread = useCallback(() => {
    void hostRef.current.api
      .status({ fresh: true })
      .then((s) => {
        rememberAssistantStatus(s);
        setAssistantCounts(s);
      })
      .catch(() => {});
  }, []);

  const conversationIdRef = useRef<string | null>(cached?.conversation.id ?? null);
  conversationIdRef.current = conversation?.id ?? conversationIdRef.current;

  // The same surface moved on to a new conversation (the chat page's Start fresh): drop the old one.
  const shownTarget = useRef(target.id);
  useEffect(() => {
    if (shownTarget.current !== target.id) nearbyRef.current = false;
    if (shownTarget.current !== target.id && target.id === 'new') {
      conversationIdRef.current = null;
      resumedRef.current = false;
      unsent.current = null;
      setConversation(null);
      setMessages([]);
      setBlocked(null);
      setResumed(false);
    }
    shownTarget.current = target.id;
  }, [target.id]);

  /** Re-reads the thread (opening it marks it read on the server, so the + dot may go). */
  const reload = useCallback(async ({ quiet = false }: { quiet?: boolean } = {}) => {
    const { api } = hostRef.current;
    let id: string | undefined = conversationIdRef.current ?? (isNew ? undefined : target.id);
    // A helper's chat carries on where it was left: this person's own, or the
    // one the household shares when owners chose that (Settings > Assistant).
    // The one painted from the device is checked once, in case that changed.
    if (target.helper && (!id || checkHelper.current)) {
      checkHelper.current = false;
      try {
        const [list, settings] = await Promise.all([api.conversations(), api.settings().catch(() => null)]);
        const shared = helperShared(settings?.settings, target.helper);
        const found = list.find((c) => c.helper === target.helper && (c.kind === 'household') === shared)?.id;
        if (found !== id && !sendingRef.current) {
          // Not the chat on show (it was deleted, or sharing changed): start from the right one.
          conversationIdRef.current = found ?? null;
          setConversation(null);
          setMessages([]);
        }
        id = found;
      } catch {
        // Offline: the brief still shows, and the first message finds the chat on the server.
      }
    }
    if (!id) {
      setLoading(false);
      return;
    }
    if (!quiet) setLoadError(null);
    // A retry with nothing on screen shows the skeleton again; a refresh under messages doesn't.
    if (!quiet && shownCount.current === 0) setLoading(true);
    try {
      if (id === 'household') id = (await api.conversations()).find((c) => isHouseholdThread(c))?.id;
      if (id) {
        const res = await api.messages(id);
        // A message going out meanwhile would vanish from the list; the send brings it back with the rest.
        if (quiet && sendingRef.current) return;
        rememberThread(res.conversation, res.messages);
        // Unchanged since the last look (most household polls): keep the same objects, so nothing redraws.
        setConversation((prev) => keepIfEqual(prev, res.conversation));
        // Older ones paged in stay, and the last page said if any are left.
        const paged = pagedIn.current === res.conversation.id;
        if (!paged) setMoreIn(res.more ? res.conversation.id : null);
        setMessages((prev) => keepIfEqual(prev, paged ? withEarlier(prev, res.messages, res.more) : res.messages));
      }
    } catch (err) {
      if (quiet) return;
      if (err instanceof AssistantApiError && err.code) setBlocked(err.code);
      else setLoadError(errorText(err, 'Could not load this conversation.'));
    } finally {
      setLoading(false);
    }
    if (!quiet) refreshUnread();
  }, [isNew, target.id, target.helper, refreshUnread]);

  useEffect(() => {
    void reload();
  }, [reload]);

  /** Reads the page of messages before the oldest one here. */
  const loadEarlier = useCallback(async () => {
    const { api, toast } = hostRef.current;
    const id = conversationIdRef.current;
    const oldest = messagesRef.current[0];
    if (!id || !oldest || loadingEarlier.current) return;
    loadingEarlier.current = true;
    try {
      const res = await api.messages(id, { before: oldest.created_at });
      if (conversationIdRef.current !== id) return;
      pagedIn.current = id;
      setMoreIn(res.more ? id : null);
      setMessages((prev) => {
        const ids = new Set(prev.map((m) => m.id));
        return [...res.messages.filter((m) => !ids.has(m.id)), ...prev];
      });
    } catch (err) {
      toast.error(errorText(err, 'Could not load earlier messages.'));
    } finally {
      loadingEarlier.current = false;
    }
  }, []);

  // What an open chat needs from the household (cost per reply, photo
  // support): read once per thread, when it first shows.
  const extrasFor = useRef<typeof reload | null>(null);
  useEffect(() => {
    if (!active || extrasFor.current === reload) return;
    extrasFor.current = reload;
    hostRef.current.api
      .settings()
      .then((s) => {
        rememberAssistantSettings(s.settings);
        setShowCost(s.settings.showCostPerReply);
      })
      .catch(() => {});
    hostRef.current.api
      .status()
      .then((s) => {
        rememberAssistantStatus(s);
        setPhotos(s.photos === true);
      })
      .catch(() => {});
  }, [active, reload]);

  // The household thread is a chat room: while it is on screen, what other members write shows up.
  const householdId = kind === 'household' ? conversation?.id ?? null : null;
  useAwakeInterval(
    () => {
      if (hostRef.current.presence() === 'here') void reload({ quiet: true });
    },
    HOUSEHOLD_POLL_MS,
    !!householdId,
  );

  const send = useCallback(
    async (text: string, photos: readonly OutgoingPhoto[] = []) => {
      const { api, toast } = hostRef.current;
      const local = pendingMessage(text, photos);
      const messageId = outgoingId(unsent, [conversationIdRef.current, text, photos.map((p) => p.path)], messagesRef.current);
      // A first try the server kept is this same message.
      setMessages((m) => [...m.filter((x) => x.id !== messageId), local]);
      setSending(true);
      sendingRef.current = true;
      setThinking(wantsAssistantReply(kind, 'app', text, conversation?.helper ?? target.helper));
      const withPhotos = photos.length ? { photos: photos.map((p) => p.path) } : {};
      try {
        const pacer = createDraftPacer(setDraft);
        const cook = hostRef.current.cook?.() ?? undefined;
        const screen = hostRef.current.screen?.() ?? undefined;
        if (looksNearby(text)) nearbyRef.current = true;
        const here = hostRef.current.here && nearbyRef.current ? ((await hostRef.current.here().catch(() => null)) ?? undefined) : undefined;
        const res = await api.send(
          {
            text,
            conversationId: conversationIdRef.current,
            kind,
            reopen: resumedRef.current || undefined,
            ...(target.helper && !conversationIdRef.current ? { helper: target.helper } : {}),
            ...(cook ? { cook } : {}),
            ...(screen ? { screen } : {}),
            ...(here ? { here } : {}),
            ...withPhotos,
            messageId,
          },
          (event) => pacer.push(event)
        );
        // A lead-in still on screen gets its moment before the stored reply replaces it.
        await pacer.settled();
        resumedRef.current = false;
        unsent.current = null;
        setResumed(false);
        const reply = res.messages.filter((m) => m.role === 'assistant').pop();
        conversationIdRef.current = res.conversation.id;
        setConversation(res.conversation);
        setMessages((m) => {
          // A message sent before may be here already, from a refresh in between.
          const back = new Set([local.id, ...res.messages.map((x) => x.id)]);
          const next = [...m.filter((x) => !back.has(x.id)), ...res.messages];
          rememberThread(res.conversation, next);
          return next;
        });
        const presence = hostRef.current.presence();
        // In view with the app in front is read; in the background the push covers it.
        if (presence === 'here') void api.markRead(res.conversation.id).catch(() => {});
        else if (presence === 'away' && reply) (hostRef.current.onAway ?? announceAnswer)({ conversation: res.conversation, reply });
        if (presence === 'here') {
          if (res.budget === 'warn') toast.message("The assistant is close to this month's budget.");
          else if (res.budget === 'over') toast.message("The assistant is over this month's budget.");
        }
        return true;
      } catch (err) {
        setMessages((m) => m.filter((x) => x.id !== local.id));
        // A model that can't take photos is a line, not a wall: the chat carries on without them.
        if (err instanceof AssistantApiError && err.code === 'assistant_photos_unsupported') toast.error(err.message);
        else if (err instanceof AssistantApiError && err.code) setBlocked(err.code);
        else toast.error(errorText(err, 'Could not send that.'));
        return false;
      } finally {
        setSending(false);
        sendingRef.current = false;
        setThinking(false);
        setDraft(null);
      }
    },
    [kind, target.helper, conversation?.helper]
  );

  const decide = useCallback(
    async (messageId: string, decision: 'confirm' | 'decline', picks?: ProposalPick[]) => {
      const { api, toast } = hostRef.current;
      setDeciding(messageId);
      try {
        const res = await api.decide(messageId, decision, picks);
        setMessages((m) => [...m.map((x) => (x.id === messageId ? res.message : x)), ...(res.outcome ? [res.outcome] : [])]);
        refreshUnread();
      } catch (err) {
        toast.error(errorText(err, 'Could not do that.'));
        void reload();
      } finally {
        setDeciding(null);
      }
    },
    [reload, refreshUnread]
  );

  const togglePin = useCallback(async () => {
    const { api, toast } = hostRef.current;
    if (!conversation) return;
    const pinned = !conversation.pinned;
    try {
      await api.updateConversation(conversation.id, { pinned });
      setConversation({
        ...conversation,
        pinned,
        kind: pinned && conversation.kind === 'quick' ? 'chat' : conversation.kind,
        closes_at: pinned ? null : conversation.closes_at,
      });
      toast.message(pinned ? (conversation.kind === 'quick' ? 'Kept as a chat.' : 'Pinned.') : 'Unpinned.');
    } catch (err) {
      toast.error(errorText(err, 'Could not change that.'));
    }
  }, [conversation]);

  /** Deletes this conversation; true once it is gone. */
  const remove = useCallback(async () => {
    const { api, toast } = hostRef.current;
    if (!conversation) return false;
    try {
      await api.updateConversation(conversation.id, { deleted: true });
      forgetThread(conversation.id);
      return true;
    } catch (err) {
      toast.error(errorText(err, 'Could not delete that.'));
      return false;
    }
  }, [conversation]);

  /** Carries on a closed quick ask: the composer comes back, and the next message reopens it with its history. */
  const resume = useCallback(() => {
    resumedRef.current = true;
    setResumed(true);
    setBlocked((b) => (b === 'assistant_conversation_closed' ? null : b));
  }, []);
  // Closed: a quick ask past its idle time, unless the person chose to carry on.
  const closed = !!conversation && !resumed && !isConversationOpen(conversation.kind, conversation.closes_at);

  // The helper this chat belongs to: the chat's own, or the one it is being opened for.
  const helper = conversation?.helper ?? target.helper ?? null;
  return { conversation, messages, kind, helper, loading, loadError, sending, thinking, draft, deciding, blocked, showCost, photos, closed, resumed, more, loadEarlier, send, decide, togglePin, remove, reload, resume };
}

export type AssistantThread = ReturnType<typeof useAssistantThread>;
