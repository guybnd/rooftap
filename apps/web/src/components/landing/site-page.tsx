"use client";

import { useRef, type ReactNode } from "react";
import styles from "./landing.module.css";
import { SITE_LOOKS } from "./site-look";
import { SetSiteLookContext, SiteLookContext, siteLookBootScript, useSiteLookState } from "./site-look-context";
import { siteLookCss } from "./site-tokens";

/** Every look's tokens, each under its own root attribute, so a switch only changes the attribute. */
const LOOKS_CSS = SITE_LOOKS.map(siteLookCss).join("\n");
const BOOT = siteLookBootScript();

/**
 * Every site page's root: the page class, the app theme the parts read, and
 * the looks' tokens (site-tokens.ts). It holds the look the page wears and the
 * visitor's pick. Pages never set a look's values themselves.
 */
export function SitePage({ children }: { children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const [look, setLook] = useSiteLookState(root);
  return (
    <div ref={root} className={styles.page} data-theme="ember" data-hue="coral" data-site-look={look} suppressHydrationWarning>
      <script dangerouslySetInnerHTML={{ __html: BOOT }} />
      <style>{LOOKS_CSS}</style>
      <SiteLookContext.Provider value={look}>
        <SetSiteLookContext.Provider value={setLook}>{children}</SetSiteLookContext.Provider>
      </SiteLookContext.Provider>
    </div>
  );
}
