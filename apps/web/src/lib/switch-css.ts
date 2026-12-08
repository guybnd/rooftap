// HOUP-695: the Switch's look under each theme kit, from core switch-look.ts
// (the values of the pick page mock, look C). The web Switch
// (components/ui/switch.tsx) carries only the Hearth classes; a theme whose
// kit draws stickers gets these rules on `[data-slot="switch"]`. By day the
// "on" fill is the page's Pop accent (`--pop-accent`, set per page by
// pop-css.ts), the same colour as the picked chip nearby.
import { LIGHT_THEME_IDS, POP_PRESS, POP_SPRING, SWITCH_KNOB, THEME_IDS, springCss, switchDropCss, switchLook, switchSink, themeKit, type SwitchDrop, type SwitchStateLook, type ThemeId } from "@homeup/core";

const S = '[data-slot="switch"]';
const ON = '[aria-checked="true"]';

/** A hard drop flattened under the track (so the press can ease between the two). */
function flat(drop: SwitchDrop): string {
  return "offset" in drop ? `0 0 0 0 ${drop.color}` : drop.soft;
}

function state(sel: string, s: SwitchStateLook): string {
  return [
    `${sel}{background:${s.track};border-color:${s.outline};box-shadow:${switchDropCss(s.trackDrop)}}`,
    `${sel} [data-part="knob"]{background:${s.knob};border-color:${s.knobOutline};box-shadow:${switchDropCss(s.knobDrop)}}`,
    `${sel} [data-part="glyph"]{stroke:${s.glyph}}`,
  ].join("");
}

/** The rules for one theme, or "" when its kit keeps the Hearth switch. */
export function switchThemeCss(theme: ThemeId): string {
  const night = !LIGHT_THEME_IDS.includes(theme);
  const look = switchLook(themeKit(theme), night, "var(--pop-accent)");
  if (!look) return "";
  const { track: T, knob: K, margin: M, glyph: G, box: B } = SWITCH_KNOB;
  const vm = (B.height - T.height) / 2;
  const slide = springCss(POP_SPRING);
  const up = springCss(POP_PRESS.up);
  const root = `[data-theme="${theme}"] ${S}`;
  const sink = switchSink(look, night);
  const pressed =
    look.press === "sink"
      ? `transform:translate(${sink}px,${sink}px);box-shadow:${flat(look.off.trackDrop)}`
      : `transform:scale(${SWITCH_KNOB.pressScale})`;
  const pressedOn = look.press === "sink" ? `box-shadow:${flat(look.on.trackDrop)}` : "";
  return [
    `${root}{width:${T.width}px;height:${T.height}px;margin:${vm}px ${B.width - T.width - M}px ${vm}px ${M}px;border:${T.border}px solid;border-radius:999px;overflow:visible;` +
      `transition:transform ${up.ms}ms ${up.easing},box-shadow ${up.ms}ms ${up.easing},background-color ${SWITCH_KNOB.fillMs}ms,border-color ${SWITCH_KNOB.fillMs}ms}`,
    `${root} [data-part="knob"]{display:flex;align-items:center;justify-content:center;width:${K.size}px;height:${K.size}px;top:${K.top}px;left:${K.left}px;` +
      `border:${K.border}px solid;border-radius:999px;translate:none;transform:translateX(0);transition:transform ${slide.ms}ms ${slide.easing}}`,
    `${root}${ON} [data-part="knob"]{transform:translateX(${K.travel}px)}`,
    `${root} [data-part="glyph"]{display:block;position:absolute;width:${G.size}px;height:${G.size}px;stroke-width:${G.stroke};transition:opacity ${SWITCH_KNOB.glyphMs}ms}`,
    `${root} [data-mark="on"],${root}${ON} [data-mark="off"]{opacity:0}`,
    `${root}${ON} [data-mark="on"]{opacity:1}`,
    state(root, look.off),
    state(`${root}${ON}`, look.on),
    `${root}:active:not(:disabled){${pressed};transition:transform ${SWITCH_KNOB.downMs}ms ease-out,box-shadow ${SWITCH_KNOB.downMs}ms ease-out,background-color ${SWITCH_KNOB.fillMs}ms,border-color ${SWITCH_KNOB.fillMs}ms}`,
    pressedOn ? `${root}${ON}:active:not(:disabled){${pressedOn}}` : "",
    `@media (prefers-reduced-motion:reduce){${root},${root}:active:not(:disabled),${root} [data-part="knob"],${root} [data-part="glyph"]{transition:none}}`,
  ].join("");
}

/** Every theme's switch rules. */
export function switchCss(): string {
  return THEME_IDS.map((t) => switchThemeCss(t)).join("");
}
