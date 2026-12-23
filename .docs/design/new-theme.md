# Add a theme

A theme is a set of values. No screen and no shared part holds a colour of its own, so a new theme changes tables, not components. This page lists the tables in the order you fill them.

Read [hearth.md](hearth.md) first. It holds the rules that every theme follows.

## Choose the shape

Each shared part has a few variants, and a theme picks one variant of each. The variants are in core `theme-kit.ts`, on `ThemeKit`.

| Shape | `sticker` | Example | What you fill in |
|---|---|---|---|
| Hard stickers | `hard` | Pop by day, Vapor by night | Tokens, a look, a kit row |
| Soft cards | `soft` | Graphite | Tokens, a values file, a kit row |
| Plain | `plain` | Ember, Sorbet | Tokens, a kit row |

A new variant of a part is new code in `packages/ui` and its web twin, with the same name on both. Its colours and sizes are one row in `packages/core/src/part-looks.ts`. A new theme that uses the variants that exist needs no component code.

## Steps for every theme

1. **Id.** Add the id to `THEME_IDS` in core `theme-colors.ts`. The typecheck then names each table that still needs a row.
2. **Tokens.** Add a `THEME_TOKENS` entry in the same file and a `[data-theme="<id>"]` block in `apps/web/src/app/globals.css`. Both hold the same values, and `globals-tokens-parity.test.ts` compares them.
3. **Kit row.** Add a row to `KITS` in core `theme-kit.ts`.
4. **Lists.** In core `theme-preference.ts`, add the family to `THEME_FAMILIES` and `THEME_FAMILY_META`. Then add the id to each list that applies: `LIGHT_THEME_IDS`, `STILL_THEME_IDS`, `SKETCH_THEME_IDS`, `POP_THEME_IDS`, `GRAPHITE_THEME_IDS`.
5. **Section hues.** A theme wears the light or dark swatches by its ground. For its own swatches, add a hue set in core `section-hues.ts` (`HUE_SETS`).
6. **Lettering.** The phone faces are in `packages/ui/src/theme/theme-vars.ts`. The web faces are the font variables in the token block.

## Steps for a hard-sticker look

1. Add a table to `POP_LOOKS` in core `pop-look.ts`. Fill in every role. The comment on each role says what it paints.
2. Set `dark` for a dark ground with bright blocks on it. `dark` is the structure of the look, not a colour: text on a block and text on the ground are then different roles.
3. Point the kit row at the table (`look: POP_LOOKS.<id>`), and add the id to `POP_THEME_IDS`.
4. For doodles on the ground, add the id to `POP_GRAFFITI_THEMES` in core `pop-graffiti.ts`.
5. If the look appears on the website demo, set its `data-look` in `apps/web/landing-static/demo/index.html`.

By day, each page also has its own colours (core `POP_PAGES`). A dark look uses its five blocks instead.

## Where parts read the look

| Where | How |
|---|---|
| Phone screens and `packages/ui` | `useThemeMaterial().look`, or `usePopPage()` for a page's colours |
| Web components | `usePopLook()` |
| Web CSS | `var(--look-<role>)` in a `[data-look]` rule |
| Phone widget, switch and pickers | core `pop-widget-look.ts`, `switch-look.ts` and `picker-look.ts`, which read the same roles |

If a part needs a colour that no role covers, add a role. Do not write the colour in the part, and do not ask which theme is on.

## Checks

| Test | What it catches |
|---|---|
| `packages/core/src/theme-kit.test.ts` | A hard-sticker theme with no look, or one missing from a list |
| `packages/core/src/pop-contrast.test.ts` | Letters that are too weak on their fill. Add the new look's pairs |
| `apps/web/src/lib/look-colours.test.ts` | A colour written by hand in a screen, a shared part or a `[data-look]` rule |
| `apps/web/src/lib/look-probe.test.ts` and `apps/mobile/src/test/look-probe.screen.test.tsx` | Each fills the look with loud test colours, then looks for real ones that remain |
| `apps/web/src/lib/twin-props.test.ts` | A setting (variant, size, tone) that a shared part takes on one side only |
| `apps/web/src/lib/part-looks.test.ts` | A tone or size table inside a shared part. The tables are in `packages/core/src/part-looks.ts` |
| `apps/web/src/lib/page-head-pages.test.ts` | A page that draws a header of its own |

Last, look at every page in the new theme on a phone and in a browser.
