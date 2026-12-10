"use client";

import type { ComponentProps, ReactNode } from "react";
import { desktopScreenSrc, screenSrc, type DesktopScreenId, type ScreenId } from "./screens";
import { lookDemoHref } from "./site-look";
import { useSiteLook } from "./site-look-context";

/**
 * An app screen in the look the page wears. Its src may differ from the
 * server's (the boot script points it at the stored look), hence
 * suppressHydrationWarning. Use it wherever a page shows a
 * screen outside the story player: a page's own top-level code runs outside
 * SitePage, so it cannot read the look itself.
 */
export function LookScreen({ id, desktop = false, ...img }: { id: ScreenId | DesktopScreenId; desktop?: boolean } & Omit<ComponentProps<"img">, "src" | "id">) {
  const look = useSiteLook();
  const src = desktop ? desktopScreenSrc(id as DesktopScreenId, look) : screenSrc(id as ScreenId, look);
  // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
  return <img src={src} {...img} suppressHydrationWarning />;
}

/** A link to the live demo, in the look the page wears. */
export function LookDemoLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  const look = useSiteLook();
  return (
    <a href={lookDemoHref(href, look) ?? href} className={className}>
      {children}
    </a>
  );
}
