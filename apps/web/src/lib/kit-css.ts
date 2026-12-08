// The theme kit's fills and type (core theme-kit.ts) as web rules, one set
// per theme whose kit has them, so a new theme's raised faces, lit ground and
// type need no CSS of their own. The phone draws the same values through
// ui Card (`face`), ui KitGround (`ground`) and theme-vars (`type`).
import { GRAPHITE_GLOW, GRAPHITE_GROUP, GRAPHITE_HEAD, groundLightCss, THEME_IDS, themeKit, type ThemeId } from "@homeup/core";
import { POP_CARD } from "./pop-css";

/** Headings and the big number: the theme's face, or Geist 600 under a 'sans' kit. */
const HEADINGS = ':is(.text-hero,.text-hero-section,[data-hero],h1,h2,h3,[class~="font-heading"])';

const mix = (alpha: number) => `color-mix(in srgb,var(--hue-glyph) ${Math.round(alpha * 100)}%,transparent)`;

/** A section tile's ring and glow under the edge light, in its own hue. */
function tileGlow(t: { ring: number; y: number; blur: number; spread: number; alpha: number }): string {
  return `0 0 0 1px ${mix(t.ring)},0 ${t.y}px ${t.blur}px ${t.spread}px ${mix(t.alpha)}`;
}

/**
 * The edge light (components/ui/edge-light.tsx) under a theme whose kit has
 * it: the corner light and the lit line, fading in after the page arrives,
 * breathing on the Now card; tiles wear their hue as a ring and a glow.
 */
function edgeRules(theme: string): string[] {
  const g = GRAPHITE_GLOW;
  const e = g.ellipse;
  const l = g.line;
  const ease = `cubic-bezier(${g.fadeEase.join(",")})`;
  const ignite = `kit-edge-in ${g.fadeMs}ms ${ease} ${g.igniteMs}ms both`;
  return [
    `${theme} :has(> .edge-light){isolation:isolate}`,
    `${theme} .edge-light{display:block;position:absolute;inset:0;border:0;z-index:-1;border-radius:inherit;overflow:hidden;pointer-events:none;background:radial-gradient(${e.rx}px ${e.ry}px at ${e.x}px ${e.y}px,${mix(e.alpha)},transparent ${e.stop * 100}%);animation:${ignite}}`,
    `${theme} .edge-light::after{content:"";position:absolute;left:${l.left}px;right:${l.rightPct * 100}%;top:0;height:1px;background:linear-gradient(90deg,transparent,var(--hue-glyph) ${l.peak * 100}%,transparent);opacity:${l.opacity}}`,
    `${theme} .edge-light[data-breathe]{animation:${ignite},kit-edge-breathe ${g.breatheMs}ms ease-in-out ${g.igniteMs + g.fadeMs}ms infinite}`,
    `${theme} .hue-tile{box-shadow:${tileGlow(g.tile.tick)}}`,
    `${theme} .pop-main .hue-tile{box-shadow:${tileGlow(g.tile.art)}}`,
    `@media (prefers-reduced-motion:reduce){${theme} .edge-light,${theme} .edge-light[data-breathe]{animation:none}}`,
  ];
}

export function kitCss(themeIds: readonly ThemeId[] = THEME_IDS): string {
  // The edge light is hidden unless a theme's kit lights it.
  const rules: string[] = [
    ".edge-light{display:none}",
    "@keyframes kit-edge-in{from{opacity:0}to{opacity:1}}",
    `@keyframes kit-edge-breathe{0%,100%{opacity:1}50%{opacity:${GRAPHITE_GLOW.breatheLow}}}`,
    // The number head's next segment (components/ui/hero-lede.tsx) breathes in the accent.
    `@keyframes kit-seg-next{0%,100%{opacity:${GRAPHITE_HEAD.segments.pulse.low}}50%{opacity:${GRAPHITE_HEAD.segments.pulse.high}}}`,
    `.kit-seg-next{animation:kit-seg-next ${GRAPHITE_HEAD.segments.pulseMs}ms ease-in-out infinite}`,
    "@media (prefers-reduced-motion:reduce){.kit-seg-next{animation:none;opacity:0}}",
  ];
  for (const id of themeIds) {
    const kit = themeKit(id);
    const theme = `[data-theme="${id}"]`;
    if (kit.face) rules.push(`${theme} ${POP_CARD}{background-image:${kit.face}}`);
    if (kit.ground) {
      const layers = [kit.ground.light ? groundLightCss(kit.ground.light) : null, kit.ground.fill].filter(Boolean).join(",");
      rules.push(`${theme} body{background-image:${layers};background-repeat:no-repeat}`);
    }
    if (kit.glow === "edge") rules.push(...edgeRules(theme));
    // Groups as cards (components/ui/group-card.tsx): the mock's .gcard, its head inside, inset hairlines between rows.
    if (kit.groups === "cards") {
      const G = GRAPHITE_GROUP;
      const card = `${theme} [data-slot="group-card"]`;
      rules.push(`${card}{border-radius:${G.radius}px;background-color:var(--card);${kit.face ? `background-image:${kit.face};` : ""}box-shadow:${G.topLight}, inset 0 0 0 1px ${G.ring}, ${G.drop};padding:2px 0 4px}`);
      rules.push(`${card} [data-slot="group-card-head"]{padding:${G.head.top}px ${G.head.x}px ${G.head.bottom}px;gap:${G.head.gap}px}`);
      rules.push(`${card} [data-slot="list-group"]{border:0;border-radius:0;background:transparent;box-shadow:none}`);
      rules.push(`${card} [data-slot="list-group"]>*{border-top-width:0;border-bottom-width:0}`);
      rules.push(`${card} [data-slot="list-group"]>*+*,${card} [data-slot="group-card-add"]{position:relative}`);
      rules.push(`${card} [data-slot="list-group"]>*+*:not([data-tier]):not([data-tier]+*)::before,${card} [data-slot="list-group"]+[data-slot="group-card-add"]::before{content:"";position:absolute;left:${G.divider.left}px;right:${G.divider.right}px;top:0;height:1px;background:${G.divider.color}}`);
    }
    // A face with no photo under soft stickers: the person's colour, dark initial (mock .ini).
    if (kit.sticker === "soft") {
      const a = GRAPHITE_HEAD.avatar;
      rules.push(`${theme} span[data-avatar]{background:var(--pop-person,var(--muted));color:${a.ink};font-weight:${a.weight};--avatar-text:${a.text}}`);
    }
    if (kit.type === "sans") {
      rules.push(`${theme} ${HEADINGS}{font-family:var(--font-sans);font-weight:600}`);
      rules.push(`${theme} [class~="font-mono"]{font-family:var(--font-sans);font-variant-numeric:tabular-nums}`);
    }
  }
  return rules.join("");
}
