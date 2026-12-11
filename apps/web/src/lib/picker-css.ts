// HOUP-726: the time and date pickers' look under each theme kit, from core
// picker-look.ts (the values of the picker pick page mock, time A). The web
// TimePicker (components/time-picker.tsx) carries only the Hearth classes; a
// theme whose kit draws stickers gets these rules on its data-slot parts. By
// day the band is the page's Pop accent (`--pop-accent`, set per page by
// pop-css.ts), the same colour as the switch and the picked chip nearby.
import { LIGHT_THEME_IDS, PICKER_CALENDAR, PICKER_CHIP, PICKER_DRUM, POP_PRESS, THEME_IDS, pickerDropCss, pickerLook, springCss, themeKit, type ThemeId } from "@homeup/core";

const BAND = '[data-slot="picker-band"]';
const CHIP = '[data-slot="picker-chip"]';
const NUM = '[data-slot="picker-num"]';
const ON = '[aria-checked="true"]';
const DAY = '[data-slot="picker-day"]';
const MUTE = '[data-slot="picker-mute"]';

/** The rules for one theme, or "" when its kit keeps the Hearth picker. */
export function pickerThemeCss(theme: ThemeId): string {
  const night = !LIGHT_THEME_IDS.includes(theme);
  const look = pickerLook(themeKit(theme), night, "var(--pop-accent)");
  if (!look) return "";
  const t = `[data-theme="${theme}"]`;
  const line = look.kind === "hard" ? PICKER_DRUM.band.border : 0;
  const chipLine = look.kind === "hard" ? PICKER_CHIP.border : 0;
  const face = look.face === "pop" ? `font-family:var(--font-pop),"Archivo Black",sans-serif;font-weight:400` : `font-family:var(--font-sans),Geist,sans-serif;font-weight:600`;
  const up = springCss(POP_PRESS.up);
  const pickedDrop = "soft" in look.bandDrop ? look.bandDrop.soft : `${PICKER_CALENDAR.pickedDrop}px ${PICKER_CALENDAR.pickedDrop}px 0px 0px ${look.bandDrop.color}`;
  const pressed = look.kind === "hard" ? `transform:translate(${PICKER_CHIP.drop}px,${PICKER_CHIP.drop}px);box-shadow:none` : "transform:scale(0.96)";
  return [
    `${t} ${BAND}{background:${look.band};border:${line}px solid ${look.bandOutline};box-shadow:${pickerDropCss(look.bandDrop)}}`,
    `${t} ${NUM}{${face};color:${look.ink}}`,
    `${t} ${NUM}[data-centre]{color:${look.bandInk}}`,
    `${t} ${CHIP}{background:${look.chip};color:${look.ink};border:${chipLine}px solid ${look.chipOutline};box-shadow:${pickerDropCss(look.chipDrop)};` +
      `transition:transform ${up.ms}ms ${up.easing},box-shadow ${up.ms}ms ${up.easing},background-color 140ms}`,
    `${t} ${CHIP}${ON}{background:${look.band};color:${look.bandInk};border-color:${look.bandOutline};box-shadow:${pickerDropCss(look.bandDrop)}}`,
    `${t} ${CHIP}:active{${pressed};transition:transform 90ms ease-out,box-shadow 90ms ease-out}`,
    `${t} ${MUTE}{color:${look.mute}}`,
    // The calendar (HOUP-727): today ringed, the picked day the band's sticker, popping back on the press spring.
    `${t} ${DAY}{color:${look.ink};border-color:transparent;background:transparent;transition:transform ${up.ms}ms ${up.easing}}`,
    look.kind === "hard"
      ? `${t} ${DAY}[data-today]{border:${chipLine}px dashed ${look.todayRing}}`
      : `${t} ${DAY}[data-today]{box-shadow:inset 0 0 0 ${PICKER_CALENDAR.softTodayRing}px ${look.todayRing}}`,
    `${t} ${DAY}[data-picked]{${face};background:${look.band};color:${look.bandInk};border:${chipLine}px solid ${look.bandOutline};box-shadow:${pickedDrop}}`,
    `${t} ${DAY}[style*="scale"]{transition:none}`,
    look.kind === "hard" ? `${t} ${DAY}:not(:disabled):active{transform:translate(${PICKER_CALENDAR.pressPx}px,${PICKER_CALENDAR.pressPx}px)}` : "",
    `@media (prefers-reduced-motion:reduce){${t} ${CHIP},${t} ${CHIP}:active,${t} ${DAY}{transition:none}}`,
  ].join("");
}

/** Every theme's picker rules. */
export function pickerCss(): string {
  return THEME_IDS.map((t) => pickerThemeCss(t)).join("");
}
