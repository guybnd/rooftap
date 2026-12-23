"use client";

import { reportError } from "@homeup/core";
import { authGateway, readUserSettings, saveSetting, saveUserSettings, useTableRealtime } from "@homeup/core";
import { useEffect, useRef, useState, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import { getSection } from "@homeup/core";
import "@/lib/use-save-settings"; // so a failed save here has its toast
import { readLocalPref, writeLocalPref } from "@/lib/local-prefs-web";

// Same-tab broadcast so every useSectionSettings() instance (notably the sidebar,
// which lives outside DataCacheProvider) reflects a visibility change immediately.
const HIDDEN_SECTIONS_EVENT = "homeup:hidden-sections-changed";
// FLUX-165: same-tab broadcast for order changes (Settings list → sidebar switcher).
const SECTION_ORDER_EVENT = "homeup:section-order-changed";

interface SectionSettings {
  defaultSection: string | null;
  lastUsedSection: string;
  hiddenSections: string[];
  sectionOrder: string[];
}

function readStringArrayMirror(key: "sections.hidden" | "sections.order"): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = readLocalPref(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function readHiddenMirror(): string[] {
  return readStringArrayMirror("sections.hidden");
}

function readOrderMirror(): string[] {
  return readStringArrayMirror("sections.order");
}

/** Mirrors a list to localStorage and tells every instance on the page (this one too), so the switcher changes with no reload. */
function showHere(key: "sections.hidden" | "sections.order", event: string, ids: string[]) {
  try { writeLocalPref(key, JSON.stringify(ids)); } catch { /* noop */ }
  window.dispatchEvent(new CustomEvent(event, { detail: ids }));
}

export function useSectionSettings() {
  const [settings, setSettings] = useState<SectionSettings>({
    defaultSection: null,
    lastUsedSection: "household",
    // Must match the server (which has no localStorage) for the first client
    // render, or the section switcher hydrates with a different tile order and
    // React throws a hydration mismatch. The localStorage mirror is applied in
    // an effect below, right after mount.
    hiddenSections: [],
    // Same SSR constraint: default to declaration order (empty) on first render;
    // the saved order mirror is applied post-mount by the effect below.
    sectionOrder: [],
  });
  const settingsNow = useRef(settings);
  settingsNow.current = settings;
  const [loading, setLoading] = useState(true);

  // Apply the localStorage mirrors after mount (not during the initial render) so
  // a hidden section / stale order doesn't flash before the DB row loads — without
  // diverging from the server-rendered HTML.
  useEffect(() => {
    const hidden = readHiddenMirror();
    const order = readOrderMirror();
    if (hidden.length || order.length) {
      setSettings((prev) => ({
        ...prev,
        ...(hidden.length ? { hiddenSections: hidden } : {}),
        ...(order.length ? { sectionOrder: order } : {}),
      }));
    }
  }, []);

  useEffect(() => {
    loadSectionSettings();
  }, []);

  // Same-tab: react to a sibling hook instance changing visibility.
  useEffect(() => {
    const onChange = (e: Event) => {
      const ids = (e as CustomEvent<string[]>).detail;
      if (Array.isArray(ids)) {
        setSettings((prev) => ({ ...prev, hiddenSections: ids }));
      }
    };
    window.addEventListener(HIDDEN_SECTIONS_EVENT, onChange);
    return () => window.removeEventListener(HIDDEN_SECTIONS_EVENT, onChange);
  }, []);

  // Same-tab: react to a sibling hook instance changing the order (Settings → sidebar).
  useEffect(() => {
    const onChange = (e: Event) => {
      const ids = (e as CustomEvent<string[]>).detail;
      if (Array.isArray(ids)) {
        setSettings((prev) => ({ ...prev, sectionOrder: ids }));
      }
    };
    window.addEventListener(SECTION_ORDER_EVENT, onChange);
    return () => window.removeEventListener(SECTION_ORDER_EVENT, onChange);
  }, []);

  // Cross-device: re-read hidden_sections + section_order when this user's settings row changes.
  const [userId, setUserId] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    void authGateway.getUser(createClient()).then(({ data: { user } }) => {
      if (!cancelled && user) setUserId(user.id);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useTableRealtime({
    table: "user_settings",
    filter: userId ? `user_id=eq.${userId}` : undefined,
    enabled: !!userId,
    topicKey: `user-settings-sections:${userId}`,
    onChange: async () => {
      if (!userId) return;
      const { data } = await readUserSettings<{ hidden_sections: unknown; section_order: unknown }>(
        createClient(),
        userId,
        "hidden_sections, section_order",
      );
      if (!data) return;
      if (Array.isArray(data.hidden_sections)) {
        const ids = data.hidden_sections.filter((x: unknown) => typeof x === "string") as string[];
        try { writeLocalPref('sections.hidden', JSON.stringify(ids)); } catch { /* noop */ }
        setSettings((prev) => ({ ...prev, hiddenSections: ids }));
      }
      if (Array.isArray(data.section_order)) {
        const order = data.section_order.filter((x: unknown) => typeof x === "string") as string[];
        try { writeLocalPref('sections.order', JSON.stringify(order)); } catch { /* noop */ }
        setSettings((prev) => ({ ...prev, sectionOrder: order }));
      }
    },
  });

  async function loadSectionSettings() {
    try {
      const supabase = createClient();

      // Get current user
      const { data: { user } } = await authGateway.getUser(supabase);
      if (!user) {
        setLoading(false);
        return;
      }

      // Try to load from user_settings (may fail if columns don't exist yet)
      const { data: settings, error } = await readUserSettings<{
        default_section: string | null;
        last_used_section: string | null;
        hidden_sections: unknown;
        section_order: unknown;
      }>(supabase, user.id, "default_section, last_used_section, hidden_sections, section_order");

      if (error && (error.code === "PGRST200" || error.message?.includes("400"))) {
        // Columns don't exist yet, fall back to localStorage
        const lastUsed = readLocalPref('sections.lastUsed') || "household";
        setSettings({
          defaultSection: null,
          lastUsedSection: lastUsed,
          hiddenSections: readHiddenMirror(),
          sectionOrder: readOrderMirror(),
        });
      } else if (settings) {
        const hidden = Array.isArray(settings.hidden_sections)
          ? (settings.hidden_sections.filter((x: unknown) => typeof x === "string") as string[])
          : [];
        const order = Array.isArray(settings.section_order)
          ? (settings.section_order.filter((x: unknown) => typeof x === "string") as string[])
          : [];
        setSettings({
          defaultSection: settings.default_section,
          lastUsedSection: settings.last_used_section || "household",
          hiddenSections: hidden,
          sectionOrder: order,
        });
        // Sync with localStorage mirrors
        writeLocalPref('sections.lastUsed', settings.last_used_section || "household");
        try { writeLocalPref('sections.hidden', JSON.stringify(hidden)); } catch { /* noop */ }
        try { writeLocalPref('sections.order', JSON.stringify(order)); } catch { /* noop */ }
      } else {
        // Initialize settings for new user
        const lastUsed = readLocalPref('sections.lastUsed') || "household";
        setSettings({
          defaultSection: null,
          lastUsedSection: lastUsed,
          hiddenSections: readHiddenMirror(),
          sectionOrder: readOrderMirror(),
        });
      }
    } catch (error) {
      reportError("Failed to load section settings:", error);
      // Fall back to localStorage
      const lastUsed = readLocalPref('sections.lastUsed') || "household";
      setSettings({
        defaultSection: null,
        lastUsedSection: lastUsed,
        hiddenSections: readHiddenMirror(),
        sectionOrder: readOrderMirror(),
      });
    } finally {
      setLoading(false);
    }
  }

  const updateLastUsedSection = useCallback(async (sectionId: string) => {
    if (!getSection(sectionId)) return;

    // Update localStorage immediately
    writeLocalPref('sections.lastUsed', sectionId);
    setSettings((prev) => ({ ...prev, lastUsedSection: sectionId }));

    try {
      await saveUserSettings(createClient(), { last_used_section: sectionId });
    } catch {
      // Silently fail
    }
  }, []);

  const updateDefaultSection = useCallback(async (sectionId: string | null) => {
    if (sectionId && !getSection(sectionId)) return;

    const before = settingsNow.current.defaultSection;
    setSettings((prev) => ({ ...prev, defaultSection: sectionId }));
    if (!(await saveSetting(createClient, { default_section: sectionId }))) {
      setSettings((prev) => ({ ...prev, defaultSection: before }));
    }
  }, []);

  const updateHiddenSections = useCallback(async (ids: string[]) => {
    const next = ids.filter((id) => !!getSection(id));
    const before = settingsNow.current.hiddenSections;
    showHere("sections.hidden", HIDDEN_SECTIONS_EVENT, next);
    if (!(await saveSetting(createClient, { hidden_sections: next }))) {
      showHere("sections.hidden", HIDDEN_SECTIONS_EVENT, before);
    }
  }, []);

  const updateSectionOrder = useCallback(async (ids: string[]) => {
    // Keep only real sections (drops stale ids); the sidebar appends any section
    // missing from this list in declaration order, so a shorter list is safe.
    const next = ids.filter((id) => !!getSection(id));
    const before = settingsNow.current.sectionOrder;
    showHere("sections.order", SECTION_ORDER_EVENT, next);
    if (!(await saveSetting(createClient, { section_order: next }))) {
      showHere("sections.order", SECTION_ORDER_EVENT, before);
    }
  }, []);

  return {
    settings,
    loading,
    updateLastUsedSection,
    updateDefaultSection,
    updateHiddenSections,
    updateSectionOrder,
  };
}
