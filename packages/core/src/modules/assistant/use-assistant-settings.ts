'use client';

// Settings > Assistant on both apps: the household's own settings (General and
// Helpers tabs), the facts it keeps (Memories tab), and each person's say over
// reply notifications (General tab and Settings > Notifications). Owners
// change the household's settings; anyone in the home can edit memories.

import { useState } from 'react';
import type { AiModelChoices } from '../../ai-providers';
import { useServerSetting } from '../../data/use-server-setting';
import type { TypedField } from '../../hooks/use-typed-field';
import { useModules } from '../../modules-store';
import type { HelperShare } from '../../settings-parts';
import { MODULE_HELPERS, helperAvailable } from '../../module-helpers';
import { parseHelperSettings, type AssistantSettings, type HelperSettings } from './assistant';
import type { AssistantApi, AssistantMemory, AssistantNotifyPrefs } from './assistant-api';

interface HouseholdAssistant {
  settings: AssistantSettings;
  isOwner: boolean;
  /** The server's model choices; missing on a server from before them, which keeps the free-text fields. */
  models?: AiModelChoices;
}

/** The household's assistant settings. Each tab loads its own copy. */
export function useAssistantSettings(api: AssistantApi, on: { saved?: (patch: Partial<AssistantSettings>) => void } = {}) {
  const { value, change } = useServerSetting<HouseholdAssistant>(api.settings);

  /** Saves what `patch` makes of the settings as they are when the save goes out. */
  const saveWith = (patch: (current: AssistantSettings) => Partial<AssistantSettings>) =>
    change(
      (s) => {
        const p = patch(s.settings);
        return { ...s, settings: { ...s.settings, ...p, trust: { ...s.settings.trust, ...p.trust } } };
      },
      async (next) => {
        const res = await api.saveSettings(patch(next.settings));
        return { ...next, settings: res.settings };
      },
    );

  return {
    settings: value?.settings ?? null,
    isOwner: value?.isOwner ?? false,
    choices: value?.models ?? null,
    saveWith,
    save: async (patch: Partial<AssistantSettings>) => {
      const saved = await saveWith(() => patch);
      if (saved) on.saved?.(patch);
      return saved;
    },
  };
}

/** The two models a household picks, in the panel's order. */
export const ASSISTANT_MODEL_FIELDS = [
  { job: 'chat', field: 'chatModel', label: 'Chats and the household thread', pickerLabel: 'Model for chats' },
  { job: 'quick', field: 'quickModel', label: 'Quick asks', pickerLabel: 'Model for quick asks' },
] as const;

type ModelField = (typeof ASSISTANT_MODEL_FIELDS)[number]['field'];

/** The free-text model fields, for a server from before model choices: what is typed shows until the server answers. */
export function useTypedModels(settings: AssistantSettings | null, save: (patch: Partial<AssistantSettings>) => unknown) {
  const [typed, setTyped] = useState<Partial<Record<ModelField, string>>>({});
  return (field: ModelField): TypedField => {
    const text = typed[field] ?? settings?.[field] ?? '';
    return {
      text,
      type: (next) => setTyped((t) => ({ ...t, [field]: next })),
      leave: () => {
        if (text.trim() !== (settings?.[field] ?? '')) save({ [field]: text.trim() || null });
      },
    };
  };
}

/** Memories tab. */
export function useAssistantMemories(api: AssistantApi) {
  const { value, change, run, replace } = useServerSetting<AssistantMemory[]>(api.memories);
  const [draft, setDraft] = useState('');
  return {
    memories: value ?? [],
    draft,
    setDraft,
    add: async () => {
      const text = draft.trim();
      if (!text) return;
      await run(
        async () => {
          const { memory } = await api.addMemory(text);
          replace((m) => [...m, memory]);
          setDraft('');
        },
        { failed: 'Could not save that.' },
      );
    },
    remove: (id: string) =>
      change((m) => m.filter((x) => x.id !== id), async () => void (await api.removeMemory(id)), { failed: 'Could not remove that.' }),
  };
}

/**
 * Helpers tab (module-helpers.ts): who sees each helper's chat, and the
 * household's own notes for it. `helpers` is null while there is nothing to
 * show (still loading, or a server from before shared helpers).
 */
export function useAssistantHelpers(api: AssistantApi) {
  const modules = useModules();
  const { settings, isOwner, saveWith } = useAssistantSettings(api);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const stored = (id: string) => parseHelperSettings(settings?.helpers[id]);
  // From the settings as they are when the save goes out, so two helpers changed in a row both stay.
  const saveHelper = (id: string, patch: Partial<HelperSettings>) =>
    void saveWith((s) => ({ helpers: { ...s.helpers, [id]: { ...parseHelperSettings(s.helpers[id]), ...patch } } }));
  return {
    isOwner,
    helpers:
      settings && modules.server('assistant.shared-helpers')
        ? MODULE_HELPERS.filter((h) => helperAvailable(h.id, (id) => modules.isEnabled(id)))
        : null,
    helper: (id: string) => {
      const current = stored(id);
      const notesText = notes[id] ?? current.instructions;
      return {
        share: (current.shared ? 'home' : 'me') as HelperShare,
        setShare: (share: HelperShare) => isOwner && saveHelper(id, { shared: share === 'home' }),
        notes: notesText,
        typeNotes: (text: string) => setNotes((n) => ({ ...n, [id]: text })),
        saveNotes: () => {
          if (notesText.trim() !== current.instructions) saveHelper(id, { instructions: notesText.trim() });
        },
      };
    },
  };
}

/** One person's switches for replies that land after they left (not the household's). */
export function useReplyNotifyPrefs(api: AssistantApi) {
  const { value: prefs, change } = useServerSetting<AssistantNotifyPrefs>(async () => (await api.notifyPrefs()).prefs);
  return {
    prefs,
    save: (patch: Partial<AssistantNotifyPrefs>) =>
      void change((p) => ({ ...p, ...patch }), async () => (await api.saveNotifyPrefs(patch)).prefs),
  };
}
