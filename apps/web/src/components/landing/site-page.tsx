"use client";

import type { ReactNode } from "react";
import styles from "./landing.module.css";
import { useSiteLook } from "./site-look-context";
import { siteLookCss } from "./site-tokens";

/**
 * Every site page's root: the page class, the app theme the parts read, and
 * the current look's tokens (site-tokens.ts). Pages never set a look's values
 * themselves.
 */
export function SitePage({ children }: { children: ReactNode }) {
  const look = useSiteLook();
  return (
    <div className={styles.page} data-theme="ember" data-hue="coral" data-site-look={look}>
      <style>{siteLookCss(look)}</style>
      {children}
    </div>
  );
}
