"use client";

import { Moon, Sun } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import styles from "./landing.module.css";
import { Segmented } from "./segmented";
import { SITE_LOOK_DATA, SITE_LOOKS, nextSiteLook, type SiteLook } from "./site-look";
import { useSetSiteLook, useSiteLook } from "./site-look-context";

const ICONS = { sun: Sun, moon: Moon } as const;

function Swatch({ look }: { look: SiteLook }) {
  const { background, ring } = SITE_LOOK_DATA[look].swatch;
  return <span className={styles.lookDot} style={{ background, boxShadow: ring }} aria-hidden="true" />;
}

const OPTIONS = SITE_LOOKS.map((value) => ({
  value,
  label: (
    <>
      <Swatch look={value} />
      {SITE_LOOK_DATA[value].label}
    </>
  ),
}));

/**
 * The top bar's look switch: every look by name. On a phone and under about
 * 1100 px it folds to one round button that flips to the next look, with a sun
 * or a moon for where it goes.
 */
export function LookSwitch() {
  const look = useSiteLook();
  const setLook = useSetSiteLook();
  if (!setLook) return null;
  const next = nextSiteLook(look);
  const Icon = ICONS[SITE_LOOK_DATA[next].icon];
  return (
    <>
      <Segmented label="Site look" value={look} options={OPTIONS} onChange={setLook} pill className={styles.lookWide} />
      <button
        type="button"
        className={cn(styles.lookFold)}
        onClick={() => setLook(next)}
        aria-label={`Site look: ${SITE_LOOK_DATA[look].label}. Switch to ${SITE_LOOK_DATA[next].label}`}
      >
        <Icon size={18} strokeWidth={2} aria-hidden="true" />
      </button>
    </>
  );
}
