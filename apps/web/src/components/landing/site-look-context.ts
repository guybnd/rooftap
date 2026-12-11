"use client";

import { createContext, useContext, useLayoutEffect, useEffect, useState } from "react";
import { DEFAULT_SITE_LOOK, SITE_LOOK_DATA, SITE_LOOK_KEY, SITE_LOOKS, asSiteLook, type SiteLook } from "./site-look";
import { DESKTOP_SCREEN_IDS, SCREEN_IDS } from "./screens";
import { readLocalPref, writeLocalPref } from "@/lib/local-prefs-web";

/** The look the page wears now. SitePage provides it; outside one every part is Pop. */
export const SiteLookContext = createContext<SiteLook>(DEFAULT_SITE_LOOK);
export const useSiteLook = () => useContext(SiteLookContext);

/** Changes the look and keeps the pick for the next visit. Null outside a SitePage. */
export const SetSiteLookContext = createContext<((look: SiteLook) => void) | null>(null);
export const useSetSiteLook = () => useContext(SetSiteLookContext);

// Layout effects only run in the browser; the server render is always the default look.
const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * The page root's look. The first render is the default look on the server
 * and in the browser, so hydration matches. Before that, the boot script
 * (siteLookBootScript) has already put a returning visitor's pick on the root,
 * so the look shows from the first paint; this reads it back before the
 * browser paints again.
 */
export function useSiteLookState(root: React.RefObject<HTMLElement | null>) {
  const [look, setLookState] = useState<SiteLook>(DEFAULT_SITE_LOOK);
  useBrowserLayoutEffect(() => {
    // The boot script put a stored pick on the root; where it never ran (a
    // page mounted in the browser), read the pick itself.
    let stored: string | null = null;
    try {
      stored = readLocalPref('site.look');
    } catch {
      // Storage off: the default look.
    }
    const booted = asSiteLook(root.current?.getAttribute("data-site-look")) ?? DEFAULT_SITE_LOOK;
    const pick = booted !== DEFAULT_SITE_LOOK ? booted : (asSiteLook(stored) ?? DEFAULT_SITE_LOOK);
    if (pick !== DEFAULT_SITE_LOOK) setLookState(pick);
  }, [root]);
  const setLook = (next: SiteLook) => {
    setLookState(next);
    try {
      writeLocalPref('site.look', next);
    } catch {
      // Private mode or storage off: the pick lasts this visit only.
    }
  };
  return [look, setLook] as const;
}

/**
 * Runs inline as the page root's first child, before the rest of the page is
 * parsed: a stored pick goes on the root, so a returning visitor never sees
 * the default look first. App screens in the static page point at the default
 * look's folder; while the page parses, each one is pointed at the picked
 * look's folder before it loads, so only that look's pictures load.
 */
export function siteLookBootScript(): string {
  const folders = Object.fromEntries(SITE_LOOKS.map((l) => [l, `${SITE_LOOK_DATA[l].screens}/`]));
  const names = [...SCREEN_IDS.map((id) => `${id}.webp`), ...DESKTOP_SCREEN_IDS.map((id) => `desktop-${id}.webp`)];
  return `(function(){try{
var look=localStorage.getItem(${JSON.stringify(SITE_LOOK_KEY)}),folders=${JSON.stringify(folders)},from=folders[${JSON.stringify(DEFAULT_SITE_LOOK)}];
if(!Object.prototype.hasOwnProperty.call(folders,look)||folders[look]===from)return;
var root=document.currentScript.parentNode,to=folders[look],names=new Set(${JSON.stringify(names)});
root.setAttribute("data-site-look",look);
function fix(img){var s=img.getAttribute("src");if(s&&s.indexOf(from)===0&&names.has(s.slice(from.length)))img.setAttribute("src",to+s.slice(from.length));}
function walk(n){if(n.nodeType!==1)return;if(n.tagName==="IMG")fix(n);else n.querySelectorAll("img").forEach(fix);}
var mo=new MutationObserver(function(ms){ms.forEach(function(m){m.addedNodes.forEach(walk);});});
mo.observe(root,{childList:true,subtree:true});
document.addEventListener("DOMContentLoaded",function(){mo.disconnect();walk(root);});
}catch(e){}})();`;
}
