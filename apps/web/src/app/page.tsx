"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useSectionSettings } from "@/lib/use-section";
import { launchSection, useModules } from "@homeup/core";

export default function Home() {
  const router = useRouter();
  const { settings, loading } = useSectionSettings();
  const modules = useModules();

  useEffect(() => {
    // Wait for the authoritative settings load (Supabase, with the localStorage
    // mirrors as its fallback) before redirecting. Firing this before `loading`
    // settles risks racing AppSidebar's own useSectionSettings() instance on a
    // cold boot, when the hidden-sections mirror hasn't hydrated yet — see FLUX-226.
    if (loading) return;

    const { basePath } = launchSection({
      chosen: settings.defaultSection,
      lastUsed: settings.lastUsedSection,
      hidden: settings.hiddenSections,
      enabled: modules.enabled,
    });
    router.replace(basePath);
  }, [loading, settings, router, modules]);

  // Return nothing — the redirect fires once settings have loaded.
  return null;
}
