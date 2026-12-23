---
title: 'Style Guide : Hearth Design Language'
---
# Hearth: the Rooftap Design Language (v2)

> **TL;DR** - One calm briefing instead of nine competing rows, now with a pulse. Hearth is the binding style guide for hierarchy, color, type, touch, motion, and haptics across every Rooftap surface, web and mobile. v2 ("Pulse + Feed", 2026-10-18, PR #329) keeps every v1 rule and adds: a huge Hero number as each surface's lede, a soft section-hued glow behind it, one identity hue per section shown only in leading tiles, a Now card you slide to finish, a day-grouped feed, rare full-screen moments, and the Ember theme pair that follows the device. Any change to `apps/web/src/**`, `apps/mobile/src/**` or `packages/ui/**` that touches rendering must conform to this document.

Built on Bricolage Grotesque (heading face), Geist, Geist Mono and Lucide. Token values live in `apps/web/src/app/globals.css`, which stays the authoritative source for web rendering; `packages/core/src/theme-colors.ts` and `packages/core/src/tokens.ts` (HOUP-67) mirror the same per-theme values for native, with a parity test guarding drift. Section identity hues live in `packages/core/src/section-hues.ts` only; web gets them as CSS from `apps/web/src/lib/section-hue-css.ts` (server-rendered in `layout.tsx`), native reads them directly. This doc defines roles and rules, never duplicate hex/oklch values here.

Rules carry stable ids (`H1`..`H6`, `M1`..`M4`, `T1`..`T4`, `PC`, `E1`..`E4`, `MO`, `HA`). Reference them in tickets and reviews. v2 patterns in §13 are cited by name (Glow, Hero lede, Now card, Feed, Moment, Spaces).

---

## 1. Core rules (H1-H6)

- **H1. One lede per surface.** Every screen and every card leads with exactly one element in display weight. Everything else steps down to body or caption. If two things feel headline-worthy, one of them is wrong. **v2:** a screen's lede is a Hero lede (§13.2): one huge number with what it counts set beside it in words ("3 of 7 left today", "12 to buy", "$2,140 this month"). Home uses the Hero step, section screens the Hero section step. Cards inside the screen still lead with a Display or Title element, never a second Hero.
- **H2. Color has four jobs, never shared.** `--primary` means *interactive*: buttons, active states, links, focus rings, hold fills, the slide-to-finish thumb (coral under Ember). Status hues mean *state* in small doses: a word, a value, a dot, a 3px meter, never a filled block. **Section hues mean *identity*** (§13.0): each section owns one hue, and it appears in exactly two places, the section's leading tile and its glow. A section hue never colors text, buttons, borders, card fills, or meters. Primary is never "healthy". **The one ground exception:** a Moment (§13.5) fills the screen with `--primary`, because it is the product saying "done", and it is dismissed with one tap. **Sanctioned exception (navigation and capture, Guy, Hearth v2 polish):** section hues also carry identity in wayfinding chrome. Every tab glyph (native and phone web) wears its section's glyph hue; the active tab sits on a soft pebble in its tile hue (one shape that glides between tabs, §8 "Tab glide") with its label in its glyph hue, and inactive labels stay muted. The More tab is neutral until the active section lives behind it, then takes that section's hue. The desktop sidebar's section grid follows the same rule. More sheet rows and capture launcher tiles lead with the section's tile; the launcher's on-this-page tile is ringed in its glyph hue; add-as chip glyphs wear their section's glyph hue. The capture '+' stays `--primary` (H5). **Sanctioned exception (Settings menu, Guy, Oct 2026):** Settings menu rows lead with a coloured tile too. Section rows wear their section's hue; the other rows (General settings, Tiles, Under this roof, Appearance, Notifications, Integrations, About, What's new, Server) each wear a fixed hue from core's `SETTINGS_MENU_HUES`, passed to `LeadingTile` as `hue`. Sign out keeps its neutral tile with a destructive glyph. Nowhere else does a section hue color text, a border or a fill.
- **H3. Meters are local.** A progress bar is scoped to the thing it measures: tile-width in a tile, ~52px inline in a row, always ~3px tall. Edge-to-edge bars are reserved for page-level operations (uploads), never status. **v2:** a Hero lede may carry its own segmented meter under the number (one 3px segment per item, at most 10, finished ones in `--primary`, the rest a faint foreground track, 6px gaps; `meterSegments` in core) whenever there is anything to count. A scaled meter never rounds real progress away: one finish fills at least one segment, and the last fills only when everything is done. The Now card's checklist (§13.3) carries the same segmented meter, in `--success` like every checklist meter.
- **H4. One border level per view.** The outer card owns the chrome (border + shadow). Inside it: inset fills, hairline dividers, spacing. Card-in-card is a smell; if a child needs its own border it wants to be its own sibling. **v2:** the Home lede region has no card at all; it sits on the ground under the glow, and its pulse tiles are translucent cards (`bg-card/70`) so the glow reads through. The glow is ground, not a border level.
- **H5. Controls live with what they control.** A filter sits inside the surface it filters (e.g. the range picker is the list card's header), styled as a recessed track with a raised neutral thumb. Accent fills budget one per layer: the tab bar's capture "+" in chrome, at most one primary action in content. On Home the Now card's slide thumb is that one primary action.
- **H6. Numbers are typographic events.** Tabular figures, value-first, unit in muted small type (`$12,084 of $7,000`). Fragments over sentences ("9 on today", not "9 things on your agenda today"). Lucide over emoji. One middle dot per line, maximum. Relative dates over raw ISO, always ("tomorrow", "3d overdue", never "2026-07-16").

Copy bans (app UI): no em-dash anywhere in UI copy; no emoji in chrome (grocery produce glyphs and recipe method glyphs are content, see tenants); sentence case everywhere; no "smart/seamless" filler.

## 2. Mobile foundations (M1-M4)

- **M1. The thumb owns the bottom.** The tab bar's raised capture "+" anchors the thumb zone (do not add FABs; it already exists in `section-switcher.tsx` / `capture-buttons.tsx`). Screen-level primary actions stay in the bottom half. Rare/risky actions (customize, settings) live top-right, deliberately out of reach.
- **M2. 44px or it isn't a target.** Rows >= 55px, header buttons >= 42px, segments >= 34px inside a >= 44px track, toggles 40x24 with padded hit slop. Visual size can whisper; hit area never does. The slide-to-finish track is 56px tall with a 48px thumb.
- **M3. Gestures first, buttons as proof.** Rows act by swipe (right = complete, left = snooze) and hold (quick edit). The Now card acts by slide (drag the thumb to the end to finish) and pages by a sideways swipe on its top; chevrons beside its page dots are the visible path. Every gesture outcome also exists on a visible path: tap opens the item, the slide thumb is a real button (Enter/Space on web, the "activate" accessibility action on native), and finishing from the Now card shows a toast with Undo. No gesture-only features.
- **M4. Sheets, not modals.** Contextual UI arrives as a bottom sheet: grab handle, `safe-area-inset-bottom` padding, live controls (no Save button when a toggle can just apply). Center dialogs only for destructive confirms, and they are the app's own: ask through core's `dialog` store (`dialog.confirm`, `dialog.prompt`, `dialog.alert`), rendered by `DialogHost` (@homeup/ui on native, its web twin), never the OS's `Alert.alert`, `window.confirm` or `window.prompt`. The host fires `warn()` as a destructive confirm appears and `remove()` on its destructive button. A Moment (§13.5) is the one full-screen surface, and it carries no decisions.

## 3. Color roles

| Role | Token | Allowed uses |
|---|---|---|
| Accent (coral under Ember) | `--primary` | Capture button, active tab/segment text, links, focus rings, hold fills, toggles-on, slide thumb, lede meter segments, the Moment ground |
| Success (green) | `--success` | Completed, under budget, checklist meters, swipe-to-done reveal. Meters + small chips only |
| Warning (amber) | `--warning` | Due soon, unassigned, snooze reveal, approaching a limit, the Now card's "Now" eyebrow. The nudge color |
| Danger (red) | `--destructive` | Overdue, over budget, tab badges, destructive text, the feed's "Earlier" header. A dot, a word, a value, a 3px meter. Never a filled block |
| Section identity | `section-hues.ts` (`--hue-tile`, `--hue-glyph`, `--hue-glow` on web) | The section's leading tile and its glow. Nothing else |

**Section hues (v2).** Home coral, Tasks lilac, Groceries mint, Costs sun, Calendar sky, Recipes peach, Setup rose, Home search teal, Checklists lime, Shopper orchid, Rewards fern, Occasions cherry, Bin night olive, Assistant indigo, Documents and Profile slate. Each hue has a light and a dark swatch (tile fill, glyph, glow) so it holds on both grounds. Feed rows take the hue of the section that owns the item (`heroItemSectionId`): a cost reminder wears the Costs tile on Home, a viewing wears Home search's.


Retired patterns: whole-card ownership tints (`cardAccent` in `task-row.tsx`) and colored rails; priority pills using warning/destructive fills; filled resting-state pills ("Needed"); **v2:** per-type tint rings in feed rows (`TYPE_STYLE` / `HERO_TYPE_STYLE`), replaced by the section tile. Identity of *people* lives in the trailing avatar (accent ring = you; dashed amber empty seat = unassigned). Priority is a tinted word in meta, not a pill.

**Chart series.** Category series in a chart (the Costs month bars and breakdown, the Home Budget Space) take one saturated hue each, spread evenly round the wheel (core `CATEGORY_COLOR`: blue, yellow, cyan, violet, pink, lime, orange, fuchsia, sky, slate) so neighbouring segments stay distinct. A series always sits next to its legend, so yellow or lime there never reads as warning or success; the series hues never leave the chart and its legend dots.

Data/score tints (e.g. apartment scoring) map onto the same roles: >= 80% success, 60-79% warning, < 60% or dealbreaker danger.

## 4. Surface ladder

| Level | Treatment | Use |
|---|---|---|
| Page | `--background` + section glow (Ember) | The canvas. Body texture and the glow live here only |
| Card | `--card` + 1px border + shadow, `rounded-3xl` in v2 | Top-level sections: feed days, Now card, widgets, Spaces tiles, and every `ListGroup` (which defaults to this card on both platforms). The only bordered level |
| Inset | darker fill, no border | Tiles, sheet groups, input wells, segmented tracks, the slide track |
| Raised | lighter fill + hairline + micro shadow | Segmented thumbs, header buttons, hover states |
| Overlay | sheet + dim + grab handle | Bottom sheets, quick-edit menus |
| Moment | `--primary` ground, full screen | §13.5 only |

## 5. Type (T1-T4)

Scale (no in-betweens; `TYPE_SCALE` in `packages/core/src/tokens.ts`):

| Step | Spec | Use |
|---|---|---|
| Hero | 88/800, tracking -0.045em, heading face, tabular | Home's lede number (`.text-hero`, `text-hero`) |
| Hero section | 64/800, tracking -0.04em, heading face, tabular | A section screen's lede number; on Home, a wide lede ("All clear"); a Moment's title (`.text-hero-section`, `text-hero-section`) |
| Display | 24/700, tracking -0.02em, heading face | Card ledes, the Now card's title |
| Title | 16/640, heading face | Row-group titles, sheet titles, a Hero lede's label |
| Body | 14/570 | Row titles, prose |
| Caption | 12/500 muted | Meta lines, a Hero lede's caption |
| Data fragment | 12/570 Geist Mono | Times, countdowns, counts in chips |
| Micro label | 10.5/680 uppercase +0.1em | Sheet group headers, the screen's name above a section lede, feed day headers, "Spaces", the Now card eyebrow |

- **T1. Fonts are the constant, themes are the variable.** No per-section fonts, no per-theme fonts. Sections get identity from their tile, glyph and glow, never from type.
- **T2. The heading face is real.** `--font-heading` is bound in `layout.tsx` (Bricolage Grotesque 600-800 via `next/font`, `swap`) and registered in `globals.css`'s `@theme inline` block; native loads the same weights through `expo-font` and the tailwind preset (`BricolageGrotesque_800ExtraBold` for the Hero steps). Scoped to Hero, Display and Title steps only.
- **T3. Mono is for fragments, not paragraphs.** Geist Mono takes the data-fragment role: times, countdowns, checklist counts, temperatures, in chips and captions. Money at value size (including a Costs Hero lede) stays in the heading face with tabular figures. Mono never sets a sentence.
- **T4. Readability floors.** Captions >= 11.5px; uppercase micro labels >= 10.5px, always +0.1em; negative tracking only at >= 16px; `tabular-nums` wherever digits columnize (both Hero steps set it); `text-wrap: balance` on headings (already global). **Sanctioned scoped exception (FLUX-1557):** the uppercase-micro-label floor binds the Micro label role only; short tag/status text inside fixed-width chips may drop `uppercase`/tracking instead of widening the pill.

## 6. The line item

The universal row. Base components: `packages/ui`'s `ListItem`/`ListGroup` (native) and `apps/web/src/components/ui/list-item.tsx` (web). Keep the slot API; restyle the dress.

**Anatomy: three slots.** Leading (identity tile or checkbox) / Content (title 14/570 + one meta caption line + optional portal line) / Trailing (max two elements: one value + one identity).

**Leading slot (v2).** Where the leading slot was a type chip (feed rows on Home, Spaces tile headers), it is now the section's **leading tile** (`LeadingTile`, §13.0): 42px in a feed row, 36px in a tile header, 56px reserved for larger headers. A done item swaps the glyph for a check on the same tile. Where the leading slot is interactive (the checkbox on Tasks and Setup rows), it stays a checkbox: a tile is never tappable on its own.

**Container:** one bordered card per *list* (H4) with hairline dividers between rows. Rows are never individually bordered cards.

**States:**
- Yours: accent ring on trailing avatar. No card tint, no rail.
- Unassigned: dashed amber empty avatar slot (tap = assignee picker).
- Overdue: 5px danger dot + relative caption ("3d overdue") in danger text. Title stays neutral.
- Priority: tinted word in meta (High = danger text, Med = warning text, Low = muted). Never a filled pill.
- Done: whole row 55% opacity + thin strikethrough + check in the leading slot. No layout shift.
- Editing (hold): accent fill sweeps from both ends (see Motion).

**Meta grammar:** `status · type · data fragments`, one middle dot between ideas, relative dates, data fragments in mono.

**Tenants matrix:**

| Tenant | Leading | Meta | Trailing | Portals |
|---|---|---|---|---|
| Grocery | item glyph (content exception) | qty · need-by, or have · shelf-life | est price | recipe (accent) |
| Task / reminder (Tasks list) | round checkbox / bell chip | relative due (Today, Tomorrow, a weekday within the week, then a short date; only the due word takes a status hue) · time · checklist meter · priority word | assignee avatar | comments once there are any (checklist opens with the row) |
| Feed row (Home) | section tile (owner's hue) | how overdue, or the time, or nothing when untimed (the day header already says the day) · source | assignee avatar | as its tenant |
| Setup item | square checkbox | store | est price | comments, links; drag handle only in reorder mode |
| Cost item | category chip | provider | amount + cadence word, payer avatar | attachments, comments |
| Document | doc-type chip | type · relative date · expiry (warn < 30d) | uploader avatar | tags (filter in place), reminder |
| Group header | chevron | micro label + count | aggregate value, tabular; colored only when semantic | never |

**Retired from rows everywhere:** inline action icon rows (comment/edit/delete/external/ellipsis: verbs go to tap/hold/swipe); resting-state pills ("Needed" is silence, bought/got = done treatment); in-row add buttons ("+ Link", "+ Reminder", "$ Price" belong to the editor); raw ISO dates.

**The portal contract (PC).** Nouns with a destination (2 attachments, 1 comment, a recipe, a tag, an open reminder) stay in the row as tappable portal chips on the second line, opening their sub-surface as a bottom sheet:
1. Chip shape is the tappable contract; plain meta text is never tappable.
2. A portal tap stops there; it never also opens the row.
3. Chips pad to a 44px hit target at ~24px visual height.
4. Max three portals per row, then a "+N" overflow chip.
5. Accent tint = leaves the section (recipe from groceries); neutral = opens in place (comments, attachments, tags).
6. Horizontal movement wins: starting a swipe cancels any portal tap.
7. A portal with nothing behind it yet (no comments) prints nothing on the row: an empty chip costs every row a line. The way to add the first one lives in the hold menu (a "Comments · Add" row), never as a "0" chip or an in-row verb.

**Search results are real rows.** A capture-search hit renders as its section's own line item (task row, grocery card, cost card, setup card, checklist and recipe rows) with that row's swipe, tick, hold menu and tap, wired to the same writes as its home screen. Only a hit with no row of its own (a viewing, an apartment, a document, a viewing-checklist item) is a plain row: leading tile, title, one meta line, chevron. Results group under one micro label per section, one ListGroup each (H4), capped at three. Inside a sheet, a mostly sideways gesture belongs to the row, and a pull-down dismisses only when every scroller under the finger is at its top.

**Checklist items.** The Completed band lists done items newest checked first, whatever the sort (core `partitionDone`), so the item just ticked sits at its top where an undo reaches for it. In the inline panels (a task row's checklist, the Now card) a tick also shows an "Item checked" toast with Undo; quick ticks coalesce into one pill with a count ("3 items checked"). Unticking shows nothing.

## 7. The pull-up editor (E1-E4)

The shared hold-to-edit menu (`TaskQuickMenuBody` in `task-row.tsx`, shared per FLUX-245) and the item sheets (`ItemFormSheet` in `packages/ui` and `apps/web/src/components/ui/item-form-sheet.tsx`).

- **E1. The header states the item.** Title (Title step) + one caption of facts: type, progress, relative due. Never raw ISO (`dueMeta()` already computes relative labels; use it). **v2:** an item sheet's header leads with the section's leading tile (`section` prop), the same tile the item wears in its row and in the feed, so opening an item feels like zooming into it. Task, cost, setup, event, viewing and document sheets pass it on both platforms; grocery and recipe sheets keep their per-item glyph (content), and take no tile.
- **E2. Property rows show their value.** Due, Repeat, Assignee, Priority each render current state right-aligned with a chevron. The whole item is readable with zero taps.
- **E3. Every property is a sub-panel.** Repeat joins date/snooze/assignee as a sub-panel instead of dumping five options inline. Sub-panels get a back row. Selection = accent text + check; commits fire `tick()`.
- **E4. Destructive sits alone.** Delete: last, its own inset group, danger text, no fill, `warn()` when the confirm appears. Groups are inset panels with micro labels, identical to the customize sheet.

## 8. Motion (MO)

Tokens (CSS variables on web, `MOTION_DURATIONS_MS`/`MOTION_EASE` in `packages/core/src/tokens.ts` on native; `transform`/`opacity` only; nothing loops except skeletons and the Assistant's working signs in §13.8; `prefers-reduced-motion` collapses to instant):

| Token | Value | Use |
|---|---|---|
| fast | 150ms swift-out | backdrop fades, fill retreats, hover |
| base | 200ms swift-out | swipe snap-back, segmented thumbs, toggles, menu pop, slide thumb return |
| slow | 300ms swift-out in / 250ms ease-in out | sheets, page draw-back, a Moment arriving |
| settle | 240ms swift-out, after a ~1.2s beat | list reflow: done row collapsing, siblings breathing up |
| gesture | none | 1:1 finger follow; release animates the remainder at base |

`swift-out = cubic-bezier(0.16, 1, 0.3, 1)`. Moving between spaces (the page shift, the tab bar's pebble and the section glow) uses **Glide** on native, `cubic-bezier(0.33, 1, 0.68, 1)` (core `MOTION_EASE.nav`, `navEase`), an ease-out cubic (Guy 2026-10-22): on a phone the shift is 60% of the width, and swift-out covered most of it in its first frames and then crawled, which read as low frame rate. Web keeps swift-out, since its shift is capped to a short nudge and Glide's slower start felt sluggish there. Exits use plain ease-in (things leave quicker than they arrive). Existing `stagger-in` page load keeps its 400ms cap.

**Choreography:**
- **Complete (swipe right):** follow 1:1; at the trigger (`SWIPE_INTENT.armPx`, 104px, one line for every theme) the check pops + `tick()`; release snaps back at base; row settles to done state (55% + strikethrough) + `success()`; after the beat the row slot collapses at settle and the list breathes up.
- **Snooze (swipe left):** amber reveal; after duration pick the row slides out left and fades at 240ms ease-in; siblings close the gap. `tick()` at threshold only (postponement is not a celebration).
- **Archive and delete (chats and Scout searches, Guy 2026-10-22):** on an Assistant chat row or a Scout search row, swipe right archives (neutral reveal, an archived row moves back) and swipe left deletes (destructive reveal, `remove()`). Both leave a toast with Undo instead of a confirm. On web the same verbs sit in the row menu (§13.7) and both apps put them in the thread's header. Archived items wait under an "Archived" row at the end of their list. The Household thread never archives or deletes.
- **Slide to finish (v2, Now card):** the thumb follows the finger 1:1 and the track fills behind it; the label fades as the thumb travels. The thumb zips as it travels and crossing 82% of the travel (`SLIDE_FINISH_AT`) arms it with the zipper's firmest click (§9 Zipper). Releasing armed finishes: the thumb lands at the end, shows a check, `pop()`. Releasing short returns the thumb at base. As it lands the check pops (to ~1.16 and back, fast then base) and a small coral burst leaves the thumb (a thin ring that swells and fades, eight sparks that travel ~26px out and fade, over slow). After ~600ms the card leaves (exit, ease-in, fade and 16px drift left), the item is marked done, and the next queue item arrives in its place (slow, swift-out, fade up from a 16px drift). Reduced motion: no pop, burst, leave or arrive; the check shows for the same beat and the next card swaps in.
- **Page turn (Now card):** the drag follows 1:1 with resistance past the ends; a release past ~22% or a flick turns it, the rest animates at base; chevrons glide at base; no haptic (paging is travel).
- **Lede meter fill:** a newly filled segment sweeps in from its left edge at slow (scaleX, swift-out); an emptied one retreats at fast; mounting never animates.
- **Moment (v2):** the coral ground fades in at slow and the check scales in from 50% at slow, and the roof dots leave it as it lands (below); reduced motion shows it instantly with no scale. It never auto-dismisses and never loops.
- **Pull tab (bottom sheet):** open: sheet slides up at slow, backdrop fades at fast, the page behind draws back to ~96% scale and dims. Close: sheet leaves at 250ms ease-in, page draws back in at slow. Drag follows 1:1; flick past 30% dismisses; `tick()` crossing the dismiss line.
- **Tab glide (Guy, tab bar polish):** the tab bar's active highlight is one pebble behind the tabs, a gently lopsided rounded shape around the active tab's glyph and label (core `tab-glide.ts`: `TAB_GLIDE_SIZE`; web draws the outline with `tabBlobPath`, native draws a rounded view with uneven corners that `tabPebbleMetrics` stretches and leans with transforms only, since animated SVG broke on Android). On a tab change it rides the page shift's own timing (§8.1 Shift: `slow`, Glide), never a separate spring: its centre is always exactly as far along the hop as the page has slid, and on that same progress it stretches into a droplet that thins as it goes, its crest leaning forward and its back drawn to a tail, widest early in the trip and back to rest as the page lands (`tabGlideEdges`, `TAB_GLIDE_STRETCH`). Web reads the glide straight off the page's Shift animation clock (`navShiftElapsedMs`); native starts it in the same JS turn the tab navigator starts the page, on the navigator's own transition spec. Its fill crossfades from the old section's tile hue to the new one on the same timing. Nothing may re-render the native tab navigator while it slides (it restarts the slide), so the (tabs) layout keeps the navigator memoized away from path and data changes. The glyph of the tab just arrived at pops once (to ~1.14 at fast, back at base); a tab that is active on first paint doesn't. Tabs squish to 0.94 while pressed. Reduced motion: the pebble jumps, no stretch, no pop. No haptic (switching tabs is travel).
- **Pop-up chat (Guy 2026-10-21):** the capture + wears the Rooftap roof mark (core `ROOFTAP_MARK`, one colour, `--primary-foreground` on `--primary`). With the assistant on, the + is also the way into the pop-up chat: a tap opens capture (which leads with a "Chat with Rooftap" row), a swipe up (the + follows the finger at 0.6, up to 36px, armed past 40px with a `tick()`, opens on release with `commit()`) or a hold (§9 "Hold to ask") opens the chat. The chat card grows out of the + (scale from 0.08 at its bottom centre, rising from the +'s centre, the +'s coral fading into the card over the first half; slow, swift-out) and minimising shrinks it back into the + (exit, ease-in). It sits over the current screen above a 40% scrim (10% on desktop, where it docks bottom right), lifts over the keyboard, and drags down by its handle to minimise. Minimised, the conversation stays; a reply that lands then lights the + dot (assistant glow) and shows the "Rooftap answered" banner with Open (Guy 2026-10-21: the dot alone was missed). The header's chats button swaps the thread for the list of chats (Household, kept chats, open quick asks, the latest closed ones, the same rows as the Assistant space); picking one opens it in the card, and "All chats" goes to the space. A load that fails or times out shows why with Try again instead of a skeleton that never ends. While a hold charges or a swipe climbs, the assistant's glow gathers round the + (its one dose of the assistant hue). Reduced motion: the card fades, the + doesn't scale or lift.
- **Household chat (Guy 2026-10-21):** the Household thread is the members' own chat room; Rooftap answers only a message that tags @Rooftap (core `wantsAssistantReply`), so the thinking dots show only then. Your messages sit right in the muted bubble; other members' sit left in a fainter bubble under their first name; Rooftap's replies stay unbubbled on the left, labelled Rooftap. While the thread is on screen it picks up what others write every few seconds, and the others get a push ("Name in Household") unless they had it open.
- **Tab slot pick (Guy, tab bar):** holding a tab for 450ms opens a sheet listing every section the household has on (bar ones marked In bar, hidden ones Hidden, the held one checked); picking one swaps the two in the saved section order (core `assignTabSlot`), so Settings > Navigation shows the same order. `commit()` when the hold fires, `select()` on a pick. The More sheet lists every visible section too, with the bar's own outlined, and rearranges them on a hold (below). Web times the pointer itself (iOS Safari has no long-press event) and also opens it on contextmenu.
- **Rearrange (More sheet, Guy 2026-10-21: "like iPhone home screen"):** the header says "Hold an icon to rearrange" (no Edit bar link). Holding any All spaces tile for 450ms (`REARRANGE_HOLD_MS`, core `space-rearrange.ts`) squeezes it to 0.94 while it charges (§9 Charge on native), then `commit()` and the grid starts rearranging: every tile tips ±1.6° on a loop, one swing per fast, neighbours on opposite swings (the one sanctioned loop besides skeletons, and only while rearranging), the header shows Done, and the bar's slots sit on a dock (a `--secondary` rounded ground behind the first cells; the grid is the section order, so the first `splitTabBar` slots are the bar). The held tile lifts to 1.12 and follows the finger 1:1 straight away; on native and touch web the same hold carries on into the drag. While rearranging any drag picks a tile up (`tick()`), the others glide aside at base, each new cell it passes `tick()`s, and the drop lands it at base with `commit()`; the order saves on drop (core `reorderVisibleSections`, hidden sections keep their places). Taps do nothing while rearranging; Done or closing the sheet ends it. Screen readers get Rearrange, then Move earlier / Move later actions; web takes arrow keys. Reduced motion: no tip, no glide.
- **Ghost reply (Guy 2026-10-21, "D seems more natural"):** while the assistant works on a reply, three faint lines (`--muted-foreground` at 15%, 12px tall, fully rounded) sit where the answer will appear, at 92%, 78% and 54% of the column. Each grows from the left to its width over 2.4s (swift-out), 1.1s after the one before, so a long wait still shows movement and nothing looks finished early. Once grown, each shimmers like a skeleton (opacity 1 to 0.45 over 2s, alternating), the sanctioned wait loop. The reply replaces the lines when it lands. Tokens in core `tokens.ts` (`GHOST_REPLY_*`); web `.ghost-line`. Reduced motion: the lines sit at full width, still.
- **Streamed reply (HOUP-509):** while tools run, one muted line under the ghost lines says what Rooftap is doing (`text-muted-foreground`, 13px, e.g. "Checking Groceries", or the change as its proposal card words it). Once the answer starts arriving its text replaces the ghost lines in place, in the reply's own type, growing as it is written; no cursor, caret or per-word animation. A lead-in the model writes before using a tool ("Let me check your list") stays on screen, with the status under it, until the answer's first words replace it, and never sooner than its reading time (core `leadInDwellMs`, 1.2 to 3 s after its last words arrived); nothing else is held back. The stored reply swaps in when it lands, so nothing moves. A server or model that can't stream keeps the ghost lines and status until the whole reply lands.
- **Pop out, pop in (Guy 2026-10-21, re-add suggestions):** tapping a "Might be running low" chip fires `tick()` and the chip pops out: it swells to 1.08 at fast (swift-out) and vanishes to 0.6 at fast (ease-in). Only then is the item re-added, and its row pops into its aisle: from 0.94 and transparent, past 1.015 at fast, to rest at base (swift-out). Add all and a Review row's Add pop their rows in the same way. Tokens in core `tokens.ts` (`POP_OUT_*`, `POP_IN_*`); native `usePopOut`/`PopIn` in `@homeup/ui`, web `.chip-pop-out`/`.row-pop-in`. Reduced motion: the item is added at once and nothing scales.
- **Word pop (Guy 2026-11-07, item sheet title):** when words in the title start setting a field ("12am", "tomorrow", "@Sam"), the word fills with the icon's six roof colours, running through them left to right, and wobbles softly (two and a half swings that die away, at most 1.6px and 2.4°) over slow + fast. Then it pops into its coral pill: from 0.82 past 1.12 to rest over fast + base (swift-out). `tick()` as it lights. Words already lit when the sheet opens stay quiet, and a lit word that only moves because you typed before it doesn't pop again. Numbers in core `word-pop.ts` (`WORD_POP_*`, `wordPopWobble`). The field can't move one of its words, so for the pop web draws the title from the mirror under the input (`.word-pop-fill`) and native draws a copy of the word over the field (`WordPop` in `@homeup/ui`). Native runs the word through the colours one after another, since a gradient fill in typed text needs a native module. Reduced motion: the word just lights.
- **Hero roll (Guy 2026-11-07, small touches):** when a Hero lede's number changes to another number it rolls like an odometer over slow + base (swift-out): counting down, the new number drops in from above and the old one falls away under the clip; counting up, the reverse. A change to or from words ("All clear") just swaps. Core `touches.ts` (`HERO_ROLL_MS`, `heroRollDirection`); both `HeroLede`s. Reduced motion: it just changes.
- **Roof dots (Guy 2026-11-07, small touches):** six dots fly out of a thing's centre into the Rooftap roof over it (the mark's open chevron), hold, then drift up 8px and fade, over slow × 2 + fast. In the icon's spectrum by default, or one colour on a coral ground. The All clear Moment lands with them over its check, in `--primary-foreground`. Core `roofDots`, `ROOF_DOTS_*`; `RoofDots` in `@homeup/ui` and web. Reduced motion: nothing.
- **Hop (Guy 2026-11-07, small touches):** a thing done in one tap squashes, hops 10px and lands with a small squash over slow + base, from its bottom edge. The bin lids hop when the bins go out. Core `HOP_KEYS`, `HOP_MS`; `Hop` in `@homeup/ui` and web. Never on mount; reduced motion: still.
- **Spectrum sweep (Guy 2026-11-07, small touches):** when a whole list is done (the last needed grocery got), a soft band of the roof colours, 35% of the screen tall at 18% strength, passes down the screen once over slow × 2 + fast (ease-in-out), with the `celebrate()` the list already fires. It never takes a touch. Core `SPECTRUM_SWEEP_*`, `justCleared`; `SpectrumSweep` in `@homeup/ui` and web. Reduced motion: nothing.
- **Spectrum once (Guy 2026-11-07, small touches):** a card the Assistant just filled with what it did (the change cards under a reply) gets one turn of the Ask sheet's spectrum edge as it arrives, over slow × 3 + base, fading in and out at its ends, then rests plain. Only a reply under 20 seconds old turns; one that was there before stays plain. Core `SPECTRUM_ONCE_MS`, `isFreshReply`; `SpectrumOnce` in `@homeup/ui`, `.spectrum-once` on web. Reduced motion: plain.
- **Timer done (Guy 2026-11-07, small touches):** a finished cook timer is waiting for you, so its head keeps a turning spectrum ring (one turn per 1.4 s) and a soft pulse to 1.06 until you tap it. This is the one touch that loops, and it is sanctioned only because it asks for a tap. Core `TIMER_DONE_TURN_MS`, `TIMER_DONE_PULSE`; the cook heads in `@homeup/ui` and web (`.timer-done-ring`). Reduced motion: a still spectrum ring.
- **Drop in (Guy 2026-11-07, small touches):** a to-do just added (from the item sheet or the quick add) arrives under Just added with a coral dot that falls 28px into its check over slow (ease-in), then the row pops from 0.94 past 1.015 to 1 over fast + base. Once per row, never on a row that was there before. Core `DROP_IN_*`, `takeDropIn`; `DropIn` in `@homeup/ui` and web. Reduced motion: the row just shows.
- **Cheer burst (Guy 2026-11-07, small touches):** the coral burst from slide-to-finish, around a thing that earned it: a ring swells off its edge and fades while ten sparks, coral and roof colours in turn, fly out and shrink, and the thing swells to 1.08 and back, over slow + base (swift-out). The Costs Hero number gets it the first time a device opens a month that finished under its goal, and the meter glows mint once with it. Never on a month still running, and once per month per device. Core `CHEER_*`, `cheerSparks`, `useUnderGoalCheer`; `Cheer` and `CheerGlow` in `@homeup/ui` and web. Reduced motion: nothing.
- **Hold to edit:** 100ms grace (`fillDelayMs`), fill sweeps from both ends over ~400ms charging as it goes (§9 Charge), `commit()` when it fires, menu pops at base (scale 0.97 to 1). Early lift retreats the fill at fast with no haptic (nothing changed).

The section glow is ground, not page (Guy, tab bar polish): it never shifts or fades with a page. **Glow drift (Guy, 2026-10-22):** on a section change it drifts along the top to the new section's place and blends into its hue. Its place follows the bar's order (core `glowDriftX`): the first section glows from the top left, the last from the top right, so the glow travels the same way the page slides. It runs on the page shift's clock, so the page, the pebble and the glow move as one (Guy found a slower glow out of sync). Web paints it once behind the routed region, outside the `route-content` group, and transitions the registered `--glow-hue` and `--glow-x`; native paints it once behind every section root (`TabGround` in the (tabs) layout, whose roots' `ScreenBackground` stay clear) and moves a band holding static glows. There each section's glow is its own static layer, drawn at a quarter size and scaled up (native SVG draws on the CPU), and a switch blends them by weight (core `glow-blend.ts`): the weights always add up to one glow and each layer's opacity is solved from what the layers above it let through, so the colour turns at the same strength the whole way, never brighter or washed out midway, and a quick second switch picks up from where the glow is. A theme's aura stays still under the drifting wash. A root's borrowed glow (Home's open lens) blends the same way, in place. Reduced motion: it swaps.

**Navigation speed (Guy, 2026-10-22):** a device-local choice in Settings > Appearance > Animation speed (core `nav-speed.ts`). Fast (the default) runs the page shift at `slow` (300ms); Smooth runs it at 550ms. The page shift, the tab bar's pebble and the section glow all read this one clock (`useNavShiftMs` on native, `--motion-nav` on web), so they never drift apart. Other motion (sheets, toasts, pops) keeps its own tokens. Reduced motion and E-Ink still make it instant.

### 8.1 Navigation choreography

Route changes use the browser View Transitions API (`document.startViewTransition()`, wrapped by `src/lib/view-transitions.ts`), not React's `<ViewTransition>` component, which needs a `react@canary` build this repo doesn't carry. Unsupported browsers, and `prefers-reduced-motion`, both fall back to a plain instant navigation.

The routed content wrapper (`app-sidebar.tsx`'s `.route-transition-region`) carries the route's named transition group (`route-content`); the sidebar, top bar, tab bar and the section glow behind the region stay in the unnamed root group with `animation: none`. Chrome never animates, on every navigation type, with two exceptions, both in step with the page: the tab bar's pebble glides to the new tab (§8 "Tab glide"), and the section glow drifts to the new section's place and hue (§8, §13.1). The phone tab bar's raised "+" has its own still group (`capture-fab`) so the shifting page never paints over it.

| Behavior | Trigger | Motion |
|---|---|---|
| **Shift** | Lateral tab switch (section change) between two sections in the bar | The page moves the way the tab bar's pebble travels. Toward the end of the bar (`shift-forward`): the old page slides left while the new one comes in from the right; back toward the start (`shift-back`) mirrors it. Distance `--nav-shift`, 60% of the width (core `TAB_SHIFT_FRACTION`), capped on web at 140px, clipped to the content region. The fade comes late so the page reads as moving, not crossfading (Guy 2026-10-22): the old page is gone 85% of the way along its travel and the new one starts to show 15% of the way along its own (core `TAB_SHIFT_FADE_AT`); `--motion-nav`, Glide on native and swift-out on web. Direction comes from the bar's order (`tabTravelDirection`). The slide starts on the tap and never waits for the new page to render: the page slides in empty over the ground and shows where it lands, rendered meanwhile, filling in as a cascade: its blocks (each card, column part or header row in view) fade and rise 10px into place one after another from the top, 40ms apart, 260ms each, swift-out, at most 16 of them ("Arrive"; reduced motion shows them at once) (web `runNavTransition` with `holdUntilSlid`; native mounts a first visit after its slide). Native does the same through the tab navigator, whose screens are ranked in the bar's order. |
| **Crossfade** | Lateral switch to or from a section that isn't in the bar | `route-content` crossfades old/new at `--motion-fast`. |
| **Descend** | List -> detail (e.g. recipes list -> recipe detail, checklists list -> checklist detail) | Destination slides in from the right at `--motion-slow`; origin draws back ~30% (`translateX(-30%)`) + dims (`brightness(0.85)`). |
| **Back** | Detail -> list, reversing a descend | Origin exits right at `--motion-exit`; destination un-draws-back and un-dims at `--motion-slow`. Never wired to the system edge-swipe-back gesture. |
| **Portal jump** | A PC5 accent chip that leaves the section (e.g. a grocery row's recipe chip -> recipe detail) | The tapped chip and the destination's lede share one `view-transition-name` (`portal-<entity>-<id>`), set at tap time via `tagPortalMorph()` and claimed on the destination only when it was reached via a portal tap (`data-nav-transition="portal"` on `<html>`). Unsupported browsers get an instant swap. |

Zero haptics fire on any pure navigation; haptics mark state changes, not travel.

Scroll restoration on Back is the App Router's own default behavior. Currently wired: section tab switches (`app-sidebar.tsx`), the recipes list <-> recipe detail pair, the checklists list <-> checklist detail pair, and the groceries -> recipe portal jump.

### 8.2 Pop motion (Guy, 2026-12-07)

Pop's stickers move on springs, not on the duration tokens of section 8. Guy picked the moves on live demos over four rounds and asked for a feel "between snappy and bouncy" with "a punch". The numbers live once in core `pop-motion.ts` and both apps read them: the phone as Reanimated springs (`springPhysics`), web as CSS transitions (`springCss`, through `lib/pop-css.ts`). The other themes keep the tokens of section 8.

| Spring | Response, damping | Web token | Use |
|---|---|---|---|
| Punchy (`POP_SPRING`) | 0.36s, 0.66 | `--pop-spring` | Pop's own spring: about 6% past its mark, back in one swing |
| press down | 0.115s, 1 | `--pop-press-down` | a sticker sinking: quick, no bounce |
| press up | 0.223s, 0.5 | `--pop-press-up` | a sticker let go: up past its rest, then it settles |
| let go | 0.072s, 1 | `--pop-press-go` | a pressed sticker that is pulled away: up at once, no bounce |

Response is the time one swing would take with no damping. Damping is the damping ratio: 1 lands without passing its mark. A move scales Punchy with `popSpring(scale, damping)`, it does not invent a spring. Each web token is a pair: `--<name>-ms` and `--<name>`, a `linear()` easing that traces the spring. Reduced motion: every spring jumps to its end (Reanimated's own setting on the phone, 0ms tokens on web).

**The press.** A sticker with a hard drop sinks straight onto it and springs back up. It moves by its own drop (3px by 4px for a sticker, 5px by 6px for a card) and the drop stays where it was, so a fully pressed face covers it. It never tilts. A sticker with no drop (an unpicked filter, a ghost button) has nothing to sink onto and keeps its small dip. No haptic: a press is a touch, not a state change (section 9).

**Only a real press sinks it (Guy, 2026-12-07: "if I come to swipe on a sticker, it shouldn't press down unless I'm actually doing a press").** In a page that scrolls, a sticker sinks once the finger has rested on it for 100ms (`POP_PRESS.restMs`). A finger that is already moving (a scroll, a row pull, a flick of the big card) never presses it. A tap too quick to press dips as the finger leaves. A sticker that was pressed and is then pulled away comes up on the let-go spring. The roof button and the tab bar are not in a scroller, so they sink at once. A mouse press is always a press, so with a mouse web sinks at once.

What sinks: sticker buttons, Home's row stickers, the big card by its head, a card that is one row (Tonight), the weather sticker, the Home filter button, a pulse tile that opens something, the checklist add button and the roof button. A control inside a row (its tick, a chip) is pressed on its own and leaves the row up.

Phone: `PopPressable` (a `Pressable` whose sticker sinks) and `PopSinkBox` (a box that sinks for a press from inside it or from a gesture), in `packages/ui/src/primitives/pop-press.tsx`. `ListGroup pressable` sinks a card that is one row, and `PopStickerRow` a Home row. Android cannot animate a hard shadow (an animated `boxShadow` blurs by at least 1px) and does not composite a fading group, so the drop is its own layer: a see-through box that carries the sticker's real, static `boxShadow`, under a face that moves by transforms only. At rest a sticker is drawn exactly as a plain one. A new sticker uses these, never a pressed style of its own, and keeps its corner radii in the style, where the layers read them. A sticker's look comes from one place: core `pop-sticker.ts` names the drop sizes (`POP_DROPS`: s 2x3, m 3x4, l 4x5, xl 5x6, xxl 6x7) and the day and night colours (`POP_STICKER_TONES`). The phone draws a sticker with `Sticker` or `stickerStyle` (`packages/ui`), and the web with `stickerAttrs` (`components/ui/sticker.tsx`) or the `--pop-drop-*` variables. No screen writes a hard shadow by hand (`hand-shadows.test.ts`). A press driven by a gesture calls the worklets (`popPressRest`, `popPressDown`, `popPressEnd`, `popPressLetGo`).

Web: the press rules in the Pop block of `globals.css`. A touch browser shows `:active` only once the finger rests and drops it when a scroll starts, which gives the rule above with no script. The drop shrinks on a `box-shadow` transition, the one exception to "transform and opacity only", since a shadow this small is cheap to paint. A sticker with a drop in its own colour wears `.pop-press` and sets `--press-drop`. A swiped row carries `data-swiping`, so its sticker comes up on the let-go spring.

**The big card is a stack (Guy's pick "stack", 2026-12-07).** Home's big card is the top sticker of a stack. Each card under it shows an edge, one step down and to the right, where a lone card has its hard drop (5px by 6px by day, 6px by 7px at night, up to two edges). The stack holds the same clear gap under it as a lone card, so nothing below moves as the queue grows or shrinks.

- Flick the top card left and it flies off and goes to the back; the stack steps up behind it. Pull right and the card before flies back in from the left and lands on top, which knocks the stack down and lets it spring back.
- The card follows the finger and leans up to 10 degrees. A pull the other way moves the card that is coming in, not the top one, which only gives a little. One card alone gives a quarter of the drag and springs back.
- A tap on a segment of the strip takes the stack to that card the short way round, one flick or one pull at a time. A tap on Home's today bar goes along the bar instead, so the mark never runs back through the wrap (HOUP-913).
- The stack's height eases from the top card's to the next card's as it steps, so a short card after a tall one does not jump.

**Finishing a card (Guy's pick "stamp").** The slide lands, then Done is stamped on the card. At the hit the card is knocked onto the stack, ink ticks fly off the stamp, and the item is finished right then, so Home's count rolls with the hit, on its own spring. The card holds for 460ms, then a corner lifts (150ms), the card flies off up and to the right (240ms) and the next one pops up from under it. With no card left, the big card's place closes over 280ms and Home's rows move up. Pop has no burst at the slide's end: the check springs up in the knob and the stamp on the card is the celebration. Anything Home shows after a finish waits `POP_CARD_LEAVE_MS`, so All clear does not land while the card is still leaving.

Phone: `packages/ui/src/components/now-card-stack.tsx`, which `NowCardPager` picks under Pop (the other themes keep the strip of pages). Every card and edge has a rank that counts along the queue; one shared value says which rank is on top, so a render in the middle of a move never jumps. The numbers are core `POP_STACK` and `POP_CARD_STAMP`.

## 9. Haptics (HA)

One principle: **haptics mark state changes, never touches.** One shared module per platform (`apps/web/src/lib/haptics.ts`, `packages/ui/src/lib/haptics.ts` with its `.native.ts` twin); the vocabulary (names, web patterns, effect steps) lives in core `tokens.ts`. Never call `expo-haptics` or `navigator.vibrate` directly.

| Pulse | Native feel | Web pattern (ms) | Fires on |
|---|---|---|---|
| `select()` | selection click | 6 | a choice changed: Switch flips, SegmentedControl picks, chips, filters, pick-one rows, sort modes, unchecking. Built into `Switch` and `SegmentedControl`, so callers never add their own |
| `tick()` | light impact | 10 | detents and small arrivals: scroll-field steps, swipe crossing its trigger line, sheet crossing dismiss line, slide-to-finish crossing its threshold, checking one item off a list |
| `commit()` | medium impact | 15 | hold-to-edit firing, drag-drop landing, quick-add submit |
| `success()` | success notification | 12, 60, 12 | task completed (swipe), a grocery marked got, save landing |
| `warn()` | warning notification | 10, 50, 10 | destructive confirm appearing, budget crossing its limit while editing |
| `error()` | error notification | 16, 40, 16, 40, 16 | a save or action that failed (error toasts fire it) |
| `remove()` | rigid impact | 22 | the delete itself, after any confirm |
| `celebrate()` | light, medium, heavy roll into success | 8, 60, 10, 60, 14, 90, 12, 60, 12 | big finishes: a checklist reaching 100%, the grocery list cleared, the All clear Moment |
| `pop()` | a 120ms full-strength thump, then a 35ms kick (Android motor; iOS heavy impact into success) | 120, 50, 35 | slide to finish landing, the payoff of the zipper |

**Effects** ride a gesture instead of answering one event (Guy, 2026-10-19, haptics pass):
- **Charge (hold to edit):** `useHoldFill` buzzes `charge()` as the fill passes `HOLD_CHARGE_STEPS` (soft, then light), so the caller's `commit()` lands as the third and firmest beat. A lift before a step is silent; a retreating fill never buzzes.
- **Zipper (slide to finish, Guy 2026-10-21: "super granular, increasingly buzzy, finishing in a satisfying loud pop", "as if the slider physically resists me", and the thumb still follows the finger exactly):** the thumb buzzes `zipper()` at each of the 28 `SLIDE_ZIPPER_STEPS`, whose gaps shrink from ~5% of the track to under 1%, and each pulse is longer than the last (`slideZipperPulseMs`, 6ms taps to 40ms buzzes), so a steady drag grinds up into one continuous buzz at the threshold (which buzzes hardest). Releasing armed lands `pop()`. At most one buzz per frame (a flick buzzes the furthest step crossed), and dragging back over a step doesn't repeat it. On Android both use the motor at full default strength (React Native `Vibration`): Expo's `impactAsync` there is a soft 43-60ms buzz and the system click primitives are tuned to whisper, both too weak for this. Length carries the climb because JS can't grade the motor's strength. iOS steps through soft, light, medium, rigid, heavy impacts; web vibrates the same lengths.
- **Hold to ask (the capture +):** holding the + plays the zipper squeezed into the hold (`askHoldZipperMs`: silent for the first 140ms so a tap stays quiet, then the 28 steps up to just before `ASK_HOLD_MS`, 560ms), and the hold lands `pop()` as the chat opens. Letting go early stops the ramp.
- **A swipe is meant (HOUP-1163, Guy 2026-12-23, after to-dos were snoozed and finished by accident):** a row's swipe runs its action only when the drag is clearly sideways, goes past the trigger line and is let go by the person. A slanted drag stays the list's scroll. A flick short of the line runs nothing, and neither does a touch the system takes away. In Pop the first command shows before the line, and grows with the `tick()` as it arms. The numbers live in core `swipe-intent.ts`. No row or theme has its own.
- **Disarm (swipe rows):** pulling a swipe back under its trigger line clicks `select()`, softer than the `tick()` that armed it.

A Moment lands with `celebrate()` as it appears, after the `success()` the finishing gesture already fired. Every pulse obeys the device-local **Haptics** switch (Settings > Appearance; `setHapticsEnabled`). `navigator.vibrate` is Android-only (iOS Safari no-ops): a haptic is always a bonus layered on visible feedback, never the only signal. Reduced motion does NOT disable haptics. Tab switches, page turns and other pure navigation stay silent.

## 10. Themes

Hearth is composition; it must survive every theme untouched. Themes own hue, radius, texture, shadow. Hearth owns hierarchy, meter scale, spacing rhythm, accent discipline.

**v2 roster: six themes in three pairs, plus E-Ink.** The Axis Mundi pair (gilt, masonry, Cinzel capitals, the meridian) was retired in Oct 2026; a stored Axis preference falls back to Match device.

| Pair | Ids | Character |
|---|---|---|
| **Ember** (default) | `ember-day`, `ember-night` | Coral `--primary`, warm paper (day) and warm ink (night) grounds, a rounder radius (1.125rem), the section glow on. |
| **E-Ink** | `e-ink` | For e-paper screens (§10.2). Neutral greys, `--primary` is ink, a 0.75rem radius. Flat and still. |
| **Sorbet** | `sorbet-day`, `sorbet-night` | The playful pastel pair (§10.3). Mango `--primary` with dark text, gummy section hues, a rainbow aura, a 1.75rem radius, Fredoka on the Hero. |
| **Lavender** | `lavender-day`, `lavender-night` | The dreamy pastel pair (§10.3). Violet `--primary`, lilac and plum grounds, an opal aura, a 1.5rem radius, Fraunces on the Hero. |

**The setting is a preference, not a theme** (`packages/core/src/theme-preference.ts`). Appearance lists the theme families (Ember, Sorbet, Lavender, E-Ink) and a Light / Dark / Auto switch above them. The mode applies to whichever family is picked: Auto follows the phone or browser's light/dark setting, Light and Dark pin a variant. E-Ink has one variant and wears it in every mode. The default is Ember on Auto. The preference is stored as one `family:mode` string under `homeup-theme-pref`; values saved before the switch (`system`, or a theme id) still parse. Both platforms and the Android widget resolve through `resolveThemePreference`, so they never disagree.

### 10.1 Axis Mundi (retired)

The Axis Mundi pair and its meridian, Cinzel capitals and gilt accent split were removed. `.cap-inscription` stays as the group-label class and now reads the body face on every theme. The `--axis` colour token stays in every theme for the identity ring.

### 10.2 E-Ink

One light theme for e-paper phones, tablets and readers. E-paper redraws slowly and ghosts every in-between frame, so the theme is **flat** and **still**. Both apps gate on core's `isStillTheme`, never on the id.

- **Flat.** No section glow, no card shadow, no blur, no gradient. One border level stays, as everywhere.
- **Still.** Every motion token is 0ms. Tab glide, the page shift, the Now card burst and the moment's zoom are off, as under the device's reduced-motion setting. Native: `ThemeProvider` mounts Reanimated's `ReducedMotionConfig` and components branch on `useStillMotion()`. Web: the `--motion-*` tokens collapse, animations and transitions are cut, and `runNavTransition` skips the View Transition.
- **Grey identity.** Every section tile wears one grey (`INK_HUE_SWATCH`, hue scheme `ink`). Grocery art draws in greys. Cost categories take a grey ramp, and the stacked chart adds a pattern per category.
- **Status by words.** The status hues are greys, so a status still needs its word ("2 overdue"), as H2 already asks.

### 10.3 Sorbet and Lavender

Two pastel pairs, picked by Guy on 2026-10-22 from the pastel theme proposals. They change colour, radius, the glow and one face. Layout and every H rule stay.

- **Own hue sets.** Each pair wears its own swatches for the fourteen section hues (`HUE_SETS` in core `section-hues.ts`, hue scheme = the theme id). Sorbet pushes them to gummy chroma; Lavender softens them and moves Home from coral to orchid. `hueSchemeTone()` gives the ground (light or dark) wherever code needs it.
- **Aura.** A fixed three-layer wash (`GLOW_AURA`) sits under the section glow and is the same on every section: pink, aqua and lemon for Sorbet, lilac, ice blue and pink for Lavender. It is still the surface's one decorative element. The glow runs louder here (`SECTION_GLOW_OPACITY`).
- **Hero face (T1 deviation, signed off with the pick).** Only the Hero steps change face: Fredoka 700 for Sorbet, Fraunces 700 for Lavender. Web: `[data-theme^=...] .text-hero`. Native: the per-theme `--font-hero` var (`theme-vars.ts`), read by the `.text-hero*` utilities in the Tailwind preset. Display, Title and Body stay Bricolage and Geist.
- **Sorbet's accent.** Mango is light, so `--primary-foreground` is dark ink. As text (link verbs) it is softer than coral; keep link verbs short and next to what they act on.

### 10.4 Marker sketch

A hand-drawn pair: everything looks drawn in ink on paper and coloured in with markers. Guy approved it on 2026-12-05 ("ok this is pretty good lets build") from the tactile redesign pick page, with the reviewer rules below. It ships beside Ember and Pop. Pop is the default by day (section 10.5). Theme ids `marker-day` and `marker-night`. Core `isSketchTheme()` gates it, so no screen names the id.

This pair breaks several rules on purpose. The sign-off covers each break:

- **No glow and no grain (breaks 13.1 and the glow half of H2).** The card blocks carry the section hue instead.
- **Ink outlines on every box (breaks H4 "one soft border level").** Cards, buttons, fields, chips, tiles and the tab bar get a 2.5px ink outline. Rows inside a card keep hairline dividers.
- **Hard drops, no blur (breaks the soft `--card-shadow`).** A quiet button, field or chip drops 3px by 4px in ink. A primary button drops 4px straight down. Both collapse to nothing on press.
- **Colour blocks in the section hue (extends H2).** A big card drops a 6px by 7px block in the glow of the section its rows' tiles wear. A card whose tiles mix sections drops plain ink. A card with no tile wears the page's section. Never random.
- **About four box shapes.** Boxes use uneven radii, cycled by position, so no two neighbours match. The roof (capture) button stays round.
- **Lettering (T1 deviation).** Shantell Sans 800 for the Hero number, with a highlighter stroke behind its lower half. Shantell Sans 700 for headings and the small uppercase labels. Rows, meta and body text keep Geist. Money figures keep Bricolage and get no highlighter (`data-money`, or a tabular heading).
- **Tiles.** Leading tiles get an ink outline and sit rotated about -3 degrees.
- **Night is "Punchy dark".** A near-black ground (`#16111b`), white text and pale lilac secondary text. Night has no grey text and no light outlines (Guy: "worst offender is the grey text fonts and maybe the white box outlines"). Outlines and drops are near-black. Big lists and mixed cards are quiet plum (`#3d2146`). A small one-section card is filled deep in its hue (`SKETCH_NIGHT_FILL`) with the bright hue as its block. The highlighter turns coral.

**No browns, no tan (Guy, 2026-12-05: "no ugly browns anywhere that reads old like a smoked in old house").** The day ground is a cool paper white, never cream. Tiles stay their bright day sticker at night. A yellow card fills plum at night and keeps its yellow block, because dark yellow reads as brown. Orange, coral and olive fills stay vivid.

Do not bring back Permanent Marker capitals or a highlighter on small labels. Guy rejected both as hard to read. Do not invert the ink for dark mode either: light outlines on a dark ground read as a wireframe.

Web: the `[data-theme^="marker"]` block in `globals.css` keys on the shared components' `data-slot` and on the classes every card wears. The per-card hue rules come from `lib/section-hue-css.ts`.

Phone: `packages/ui/src/theme/sketch.tsx` gives the shared components their sketch style (`useSketchBox`, `useSketchSmall`, `useSketchControl`). Each `LeadingTile` registers its hue with the nearest box, so the box knows its block colour. `Card`, `ListGroup`, `NowCard`, `StatTile`, `Button`, `Input`, `SegmentedControl`, `SectionSearchBar`, `HeroLede` and the tab bar use it. A screen's own hand-made box stays plain until it moves onto a shared component. `font-heading` reads the per-theme `--font-heading` var, so headings switch face with no screen change.

### 10.5 Pop

The comic-sticker day theme, and the default by day. Guy approved it on 2026-12-05 ("ok think we are done. this will be the new main theme, the day one") and confirmed the reading: Pop is the default day theme, and Ember and Marker sketch stay selectable. Theme ids `pop-day` and `pop-night`, family `pop`. Its night is Vapor (below). Core `isPopTheme()` gates it, so no screen names the id. The phone also sets `material.sketch` under Pop, and each sketch helper then draws Pop's version.

This theme breaks several rules on purpose. The sign-off covers each break:

- **No glow and no grain (breaks 13.1).** The page ground takes a faint cool tint of the page's ground colour instead (`color-mix` of 9% into white). Never cream or tan.
- **Ink outlines on every box (breaks H4).** Ink `#161616` at 2.5px on cards, stickers, fields, the tab bar and the top bar. Text and secondary text are ink. No grey text.
- **Hard offset shadows, no blur.** Cards drop 5px by 6px. Stickers wear a 3px ring in their own colour, then a hard ink drop.
- **Four colours per page (extends section 3).** Each page has its section hue as the page colour, one opposite accent, and a cool ground tint and button tint (core `POP_PAGES`, `popPage()`). The accent fills only the picked filter, the main button and the marker strokes. Home, Tasks, Groceries and Costs are Guy's picks. The other hues follow the same rule.
- **Cards wear their tile's colour (extends H2).** A small card with one tile is filled in that tile's colour, with a halftone fade in one corner and a shadow in a deep shade of the hue. A list, or a card that mixes sections, is white with a shadow in the page colour.
- **Blob tiles.** An organic blob per hue, a pale fill, a 2px ink outline and a small ink drop. Straight, never tilted.
- **Stickers.** Buttons, filters, chips and round icon buttons are pills tinted in the page's button colour, never white. They sit straight. A press sinks one onto its hard drop and it springs back up (section 8.2). It never tilts: the first build tilted a pressed sticker about 4 degrees, and Guy picked the straight sink on 2026-12-07.
- **Lettering (T1 deviation).** Archivo Black for the Hero number, headings and the small uppercase labels. Row titles at weight 650. Body text keeps Geist.
- **Marker strokes.** Two or three crisp strokes, seeded per spot (core `popMarker()`), behind the Hero number (accent), section labels and Costs card titles (pale accent) and the picked bottom-bar tab (page colour). A stroke is bigger than its text and never leaks out of its card. In the bottom bar the lines pen in one at a time, left, right, left, 130ms each with a 95ms stagger.
- **Bars and charts.** 10px bars with an ink outline, a flat accent fill and hatching for the rest. The Costs budget bar is 22px with a hard shadow. Chart columns are outlined, months to come are hatched, and this month has an accent cap.

**No browns (Guy, 2026-12-05: "no ugly browns anywhere that reads old like a smoked in old house").** A deep shade of orange, gold or coral reads brown, so warm cards get a bright shadow, gold fills turn lemon, and glyphs on warm tiles are ink. The warning colour is bold ink text, with clean yellow `#FFE566` chips and `#FFCC00` dots. Check each new screen with the brown scanner (`/design/neo-brutalist/brown.js` in the project files).

Web: the `[data-theme="pop-day"]` token block and the `[data-look]` rules in `globals.css`, plus the per-hue and per-page values and the spring tokens from `lib/pop-css.ts`. Phone: `packages/ui/src/theme/sketch.tsx` (`usePopPage`, `popSticker`, Pop branches of `useSketchBox`, `useSketchSmall` and `useSketchControl`), `PopMarker`, `LeadingTile`, `SegmentedControl`, `Button`, `HeroLede`, the tab bar and the ground in `TabGround`. How Pop moves: section 8.2.

Every colour of a Pop look is one role in core `pop-look.ts`, and phone and web read the same table. To add a look, follow [new-theme.md](new-theme.md).

**Vapor, Pop's night** (`pop-night`, Guy picked it on 2026-12-05 after seven rounds). It keeps the day's shapes: solid blocks, thick outlines, hard shadows, sticker buttons and marker strokes.
- The ground is dark purple with a faint cyan grid. Lists, long cards, fields and the bars are purple panels with white text and a pink hard shadow.
- Five night colours at one strength: pink, lemon, mint, cyan and lavender. Each section hue maps to the nearest one (core `vaporName()`).
- A small one-section card is a bright block in its night colour with ink text. Its shadow is the opposite colour, and a tile inside it is ink with its glyph in the block colour.
- Quiet stickers are cyan, the picked one is pink, and the main action is lemon. A quiet button inside a block is ink with white text. The roof button is pink with an ink mark.
- The big number is ink on a marker of three hard bands: lemon, a lemon and pink mix, and pink. Section labels are white on a deep stroke of the page colour, and pink on lemon pages.
- Rejected on the way, so do not drift back: muted or pastel dark, thin coloured outlines on dark cards, glow, near-black with bright cards, and pale lists at night.
## 11. Layout and component conventions

- **Page padding:** `p-4 sm:p-8`. **Content widths:** `max-w-7xl` dashboard, `max-w-3xl` forms/settings, `max-w-2xl` detail views.
- **Card grids:** `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4`; section gaps `mb-8`.
- **Cards at rest:** border defines elevation (H4), soft resting shadow only (`--card-shadow`). v2 cards are `rounded-3xl`. Hover may add `border-primary/30`.
- **Buttons:** primary = filled accent (respect the H5 accent budget); ghost for inline verbs; `rounded-xl` standalone, `rounded-lg` inline.
- **Empty states:** centered; icon in `rounded-2xl bg-primary/10 p-5`; one headline, one short description, one CTA. Native/universal screens use the shared `packages/ui/src/components/empty-state.tsx` (`EmptyState`) instead of a hand-rolled dashed box (HOUP-169).
- **Searchable picker:** `src/components/ui/searchable-picker.tsx` is the canonical "pick one of many" control. Use it over a bare `<select>` for long/categorised lists.
- **Pulse tile:** `src/components/ui/pulse-tile.tsx` is the canonical inset "stat" tile for a lede's pulse strip (`label` micro-caption + `value` tabular figure + optional `meter` + `tone`). Omit `meter` for a delta/bare-count tile (H3).
- **Section screen shell:** `packages/ui/src/components/section-screen.tsx` (`SectionScreen`) owns the native section screen scaffold: `ScreenBackground` (texture + glow) + `ScrollView` + safe-area math + padding/gap + the H1 lede slot (HOUP-169).
- **Section screen head (v2):** a micro label naming the screen on the left with the screen's actions on the right, then the Hero lede on the ground, then the screen's cards. The screen's name is never also a Display title.
- **Compact section head (Groceries, Guy's sign-off 2026-10-20):** a screen whose list is the work can drop the micro label and use the inline Hero lede (`layout="inline"`): the number, its label and caption stacked beside it, and the screen's actions at the row's end (one or two direct shortcuts, More, then Add). Secondary controls go in an `ActionMenu` (More; a list-view menu beside search, with a coral dot while a filter hides rows). The lede shrinks into the slim bar of the page head (§13.2) with the screen's shortcuts and Add. A wide web page keeps its collapsed bar: the count in the Display step with its label and caption, then the shortcuts and a round Add. Totals that aren't the lede move to a summary card at the end of the list ("This trip"), not a pulse strip.
- **Folders and files:** folders lead as a grid of neutral tiles (2 columns on phone, 3 on wide screens) under a "Folders n" micro label; documents follow as line items in one card per section ("Expiring soon n", then "Files n"). A folder never shares a card with documents. Inside a folder the path heads the screen as micro labels and the Hero lede counts that folder's subtree ("3 in Home").
- **Bottom clearance:** a list above the in-flow tab bar clears only the capture button's raised lip (about 32px). The tab bar pads the safe area itself, so adding `insets.bottom` or a floating-bar allowance again leaves an empty band under the last card.

## 12. Rollout map

Epic: **FLUX-268** (v1).

1. **FLUX-269** - Home summary hero recomposition (lede, people line, 2x2 pulse grid, tip line).
2. **FLUX-270** - The list card: range picker + quick-add into the list header, type filter beside the count.
3. **FLUX-271** - Unified line item + portal contract across all sections.
4. **FLUX-272** - Pull-up editor property rows + inset groups on customize/settings sheets.
5. **FLUX-273** - Section pages: ledes + pulse strips for Costs, Groceries, Setup, Appointments.
6. **FLUX-274** - Motion and haptics pass (tokens, haptics.ts, sheet slide + draw-back, choreography).
7. **FLUX-275** - Type pass (bind `--font-heading`, load Geist Mono, readability floors).

**v2 (Pulse + Feed), PR #329:** Ember pair + Match device; section hues, tiles and glow; Hero ledes on Home, Tasks, Groceries, Costs and Calendar; the Now card with slide to finish; the day-grouped feed; the All clear Moment; Spaces; item sheet tiles; then Hero ledes on Recipes, Setup, Documents, Checklists, Home search and Appointments. Both platforms. Not yet done: the weekly recap Moment (deferred).

## 13. v2 patterns (Pulse + Feed)

Each pattern has one component per platform; screens never hand-roll them.

| Pattern | Native (`packages/ui`) | Web (`apps/web/src/components/ui`) |
|---|---|---|
| Leading tile | `leading-tile.tsx` | `leading-tile.tsx` |
| Section glow | `section-glow.tsx` (`TabGround` under the tabs; `ScreenBackground sectionId`, `SectionProvider`) | `section-glow.tsx` (mounted once in `app-sidebar.tsx`, behind the routed region) |
| Hero lede | `hero-lede.tsx` | `hero-lede.tsx` |
| Slide to finish | `slide-to-complete.tsx` | `slide-to-complete.tsx` |
| Now card | `now-card.tsx` | `now-card.tsx` |
| Moment | `moment.tsx` | `moment.tsx` |

Data rules live in core so both apps agree: `section-hues.ts` (hues), `feed.ts` (`groupFeedItems`, `feedDayLabel`, `heroItemSectionId`, `todayProgress`, `pickNowItem`, `meterSegments`, `earnedAllClear`).

### 13.0 Section hues and the leading tile

A rounded square in the section's tile hue holding the section's own Lucide glyph (its `sections.ts` icon) in the glyph hue, stroke 2.1. It is identity, not a control: it never takes a tap of its own and never carries a badge. Unknown sections fall back to slate. The tile also leads each More sheet row and capture launcher tile; a count that belongs to the section (overdue tasks) trails the row, never sits on the tile.

### 13.1 Glow

A soft radial wash of the current section's glow hue from the top of the screen, behind content, about 420px tall, fading to nothing. Under the tabs it sits at the section's place in the bar's order, from the top left for the first section to the top right for the last; elsewhere (a pushed screen, a sheet) it rests in the top right. Strength is per scheme (stronger on dark ground). One glow per screen, always the current section's (or the one its root borrows); it holds still while content scrolls and pages shift over it, and its only motion is the drift into the next section's place and hue on a section change (§8 "Glow drift"). Every theme except E-Ink (§10.2). Never put a second glow inside a card.

### 13.2 Hero lede

The screen's H1. One number in a Hero step, its label in words beside it (Title step, muted), at most one caption line of fragments under it, and the H3 lede meter whenever there is anything today. It sits on the ground, not in a card. Rules:
- Count what the person can act on now ("left today", "open", "to buy", "on today"), not totals of history.
- A non-numeric or wide value ("All clear", a money amount) uses the Hero section step, also on Home.
- Status in the caption is a tinted fragment ("2 overdue" in danger text), never a tinted Hero number, except a lede that *is* a status (over budget) may take `tone`.

**The page head (Guy's pick A, 2026-12-23).** A section screen's lede and its buttons are one part, `PageHead` (`@homeup/ui` and its web twin; numbers and paths in core `page-head.ts`). As the page scrolls it shrinks into a slim bar the way Home's header does, and it follows the scroll with no timing of its own:
- The bar is 56 px. The number shrinks to 0.44 of its size, and its label sits beside it at the label's own size.
- The buttons keep their size and move up into the bar. The caption, the meter and anything else fade out over the first 30%.
- A line under the bar fades in from 0.75 to 1. A press on the bar goes back to the top.
- On the phone a page scrolls in `PageList` or `PageScroll`, which own the head. On web the head is a direct child of the page's column, and it folds at phone width only.
- A page never draws a `HeroLede` of its own for its head (`page-head-pages.test.ts`).

### 13.3 Now card

On Home, under the lede: the next few things to do, one card at a time (`pickNowQueue`: timed open items soonest first, then overdue to-dos, then open to-dos due today; never an undated or done item; the count and the today bar take the same items, core `buildTodayItems`; at most `NOW_QUEUE_MAX` = 8; the first is `pickNowItem`). A bordered `rounded-3xl` card: leading tile, an eyebrow micro label ("Overdue" in danger, "Now" in warning when due within the hour, otherwise "Next up" or "Today" muted), the title at Display, one meta line (time · countdown in mono, source), and slide to finish when the item is a task or reminder.

The card is a pager: swipe sideways on its top (tile, title, meta) to look ahead or back; the slide track keeps its own drag and never turns the page, and a vertical drag stays the screen's scroll. Page dots sit under the card with a chevron either side (the visible path, M3). The pager follows the head until the person pages, then holds their item; when it leaves, the next one takes its place (`nowQueueIndex`). Cards in the pager share the tallest card's height, slide track at the bottom.

Tapping the card opens the item (`heroItemOpenTarget`): a reminder shown while Tasks is off its owner screen, any other task its editor, a viewing its listing, a pulled event Google Calendar. A dated checklist's to-do opens in place instead: its card carries the list's own segmented meter under the meta line ("3 of 8", H3), a chevron on the top marks it, and tapping the top shows the list inside the card (the same inline panel a task row opens, with "Open full checklist" for the detail screen) and folds it again. Turning the page folds it; an open card grows alone while its neighbours keep their own height. Finishing celebrates on the card (§8), then the next item takes its place, with a "Done" toast and Undo. The finish burst is not a Moment: one shot, tied to the thumb, never a ground. At most one Now card per screen, and only on Home.

On Home a done feed row undoes only on purpose: swipe right, the hold menu's "Mark not done", or the Done toast; a tap never un-ticks (meta: "Done · swipe to undo").

### 13.4 Feed

Home's agenda list. Items group under micro-label day headers (`feedDayLabel`): Earlier (danger text, for overdue), Today, Tomorrow, weekday names within a week, then short dates, then "No date". Each row is a line item with the owner section's tile (§6) and a single trailing fact: how overdue it is, its time, or nothing for an untimed item (`feedRowWhen`). The feed sits on the page ground, not inside a card: each day is its own soft card under its header (one border level, H4). The controls sit above the feed, where they act (H5): the range (Today, Week, Month, Upcoming) and quick add on the first row, then the count, the type filter and the Mine toggle. A quiet "All tasks" link closes the feed.

### 13.5 Moment

A full-screen `--primary` ground that marks a real milestone, with a check, a Hero section title, one caption, an optional detail line, and one dismiss button. Only one moment exists today: **All clear**, when the last open item today is finished (`earnedAllClear`), at most once a day per device (`homeup-all-clear-shown`). Rules: never for routine completions, never more than once a day, never with a decision or second button, never confetti or loops. Any tap or Escape dismisses.

### 13.6 Spaces

On Home, below the feed, a micro label "Spaces" heads the section tiles (groceries, costs, setup and the rest). Each tile header leads with its section's 36px tile and a Title-step name. Spaces replaces a separate navigation tab: the tab bar keeps its sections, and Home shows their pulse.

### 13.7 Desktop shell (Guy, 2026-10-21)

From the `md` width up, the web app runs under a **top bar** instead of the phone's tab bar (`components/top-bar.tsx`). It holds, left to right: the Rooftap mark, every visible space as its glyph in its glyph hue (the navigation exception in H2), then Settings and the profile menu (name, theme, sign out). Each space sits in a fixed slot, so nothing moves when a name appears: the active space's short name shows under its glyph, and hovering or focusing another shows that name in its place (one name at a time). The active slot rides the same pebble as the phone bar (§8 "Tab glide"), gliding sideways on the page's Shift clock. A space with more than one page (Groceries' Item Library, Checklists' Templates) shows them as a row of links under the bar. Settings screens get the settings menu as their own left column.

The roof + docks at the bottom right of the screen (`DockCaptureFab`), with the phone +'s tap, hold and swipe; capture and the pop-up chat open out of it as docked cards, like a messenger window, and toasts stack above it.

From the `lg` width up, pages lay out as boards (`useWideLayout`): wider containers and columns where the content has them. On Home the lede sits beside the day ribbon (always open on a wide screen) and the Now card, which finishes with a "Mark done" button instead of the slide; the feed becomes a **week board** (core `weekBoardColumns`): one column per day from today, each headed by its date number, its day label and that day's forecast (`WeatherData.days`), with Earlier leading and Later and No date closing it, scrolling sideways past the fifth or so column. Spaces stay below, as on the phone. A narrow column wraps row titles and shows an assignee as their avatar alone.

**Desktop Home in Pop (Guy's pick B, 2026-12-05).** Home starts as a **Today band** across the full width: the lede, the day ribbon and the Now card in three columns, with Tonight under the Now card. The Now card is as tall as the card on show (`NowCardPager fitActive`), not the tallest card in the queue. Under the band, the week board shows three days on the left, and Groceries, Budget and Bills sit in a right rail. The small spaces go two by two under the board. A module with a set height scrolls inside its own frame (`.desk-pinned`), so its border and shadow stay whole. Arrange still moves and resizes every module. A summary narrower than 10 columns goes back to the two-column layout.

Right-click on a row opens its hold menu at the pointer (`PopMenu` anchors to the last right-click inside its row).

Settings > Appearance > "Layout on wide screens" switches a browser back to the classic sidebar with one-column pages (`lib/desktop-layout.ts`, mirrored on `<html data-layout>` before first paint). Phones and the native app are unchanged: the Expo app ships for portrait phones, so the desktop shell has no native twin.

### 13.8 The Ask sheet (Guy, 2026-11-07)
The Assistant's pop-up chat has three parts with a hairline between each: the header, the conversation and the composer band (`--muted` at 40%).

- **Rooftap's tile.** Rooftap shows up as the app icon in small: the spectrum roof and the coral tap dot on the icon's dark tile (core `ROOFTAP_SPECTRUM`, `ROOFTAP_TILE`). It leads the header and every reply, with the name "Rooftap" above the reply. People's messages are bubbles with one edge.
- **Header.** The chat's name, and under it what it is: "New quick ask", "Pinned chat", "Everyone in the home", the minutes a quick ask stays open, or "Listening" (core `popupStatus`).
- **Empty sheet.** A greeting by the time of day, one line on what Rooftap does, then "Try asking": four asks from the enabled modules as line items. Each module declares its asks in its manifest (`askStarters`). An ask must plan, change or join things, never repeat what Home shows. An ask that needs another module names it (`with`) and shows only while that module is on. The meta line names the modules it touches. The four change each day (core `askStarters`). A "Looking at" chip over the composer names the screen behind the chat.
- **Living edge.** A ring of the roof's colours runs round the sheet's edge and turns. One turn takes 14s at rest, 5s while listening and 1.4s while Rooftap works. While it works the ring also thickens from 1.5px to 3.5px and its width wobbles by 1.25px every 700ms. Paces ease into each other over 600ms (core `ASSISTANT_EDGE_*`; `SpectrumEdge` in packages/ui, `.spectrum-edge` and `useSpectrumEdge` on web). This loop and the tap dot's hop over the roof while Rooftap works are the sanctioned exceptions to "nothing loops". Reduced motion stops both and keeps the ring's width.
- **Voice.** A mic sits in the composer while the box is empty. Listening, the composer becomes a level meter in the roof's six colours, the words so far and a stop square (hold to cancel). The ask sends when the person stops talking. A tick haptic marks the start and the end. The phone uses its own speech recognizer; web uses the browser's, and hides the mic where there is none (core `useVoiceInput` with a platform `VoiceEngine`).

### 13.9 Rooftap across the app (Guy, 2026-11-07)
The Ask sheet's look carries to the other places where Rooftap speaks or where you add things.

- **The mark is the Assistant's glyph.** The tab bar, sidebar, section lists and the "@Rooftap" mention use the mark in one colour (`rooftap` icon id, `RooftapGlyph`). A row that leads with Rooftap uses its tile (`RooftapTile`): the Home tile, the chat row in Capture, "Ask Rooftap". Sparkles stays only for features that suggest things, not for Rooftap itself.
- **Capture.** The title and the field sit on the composer band (`--muted` at 40%) under the handle. Below it, everything is one group with hairlines: the chat row, then the add cells four across. "Add as" is a group of rows, not chips.
- **Assistant space.** The header is Rooftap's tile, the name and the caption. Changes waiting on your OK lead as one row, not a Hero. Two "Try asking" starters sit under the ask field. The spinning edge stays on the Ask sheet only.
### 13.10 Empty screens (Guy, 2026-11-07)
A module screen with nothing in it yet shows the empty state's "Try" layout: the module's tile (section hue, never coral), a headline, one line on what lands here, then a "Try" group. The group's rows are the screen's own add, the module's first steps (manifest `firstSteps`, each opening another screen while its module is on) and one of the module's Ask Rooftap starters while the Assistant is on (core `emptyFirstSteps`; `FirstSteps` in each app). A list filtered down to nothing is not empty: it shows one quiet line. Every empty state's tile wears the section hue, with or without first steps.

### 13.11 Hold menu (Guy, 2026-11-07)
The long-press sheet on the phone opens with the item in a tinted band: the row's section tile, its name on up to two lines, and what kind of thing it is. Under the band, the main moves (state, set and edit actions with an icon, up to four, when there are at least three) sit side by side in one strip, each an icon over a short label. The other actions follow as one group of rows, and Delete sits alone in its own group at the bottom. The right-click menu on web keeps its list and keyboard flow but opens with the same tinted band and section tile.

### 13.12 First run and the Settings lede (Guy, 2026-11-07)
The sign-in, server and no-household screens open with the Rooftap mark on its dark tile over a soft wash of the roof's spectrum (`RooftapHero` in each app). The wash is still: these screens add no motion of their own. Under the mark sit one headline and one line. On the phone the server shows as a small chip with Change. Fields stack in one group with hairlines between them (`FieldGroup`), and an error sits under the group as one line of words in the status hue. The server picker lists the official server and "Your own server" as two rows. The no-household screen lists waiting invitations as rows with Review, then a row to start a new household. The tile picker (Guy, 2026-11-10) leads with three starting sets as one radio group: Everyday, Moving house and Everything, each with its name, a tile count, one line and a strip of its tiles' small tiles. The full list of switches folds under "Choose myself", each tile with one line on what it does for the others. The primary button names the set ("Start with Everyday"), and "Look around a sample home first" sits under it. For a new household's first two weeks, Home shows a First week card under the lede: the Home tile, a local segmented meter in `--success`, and one row per step with one link, until every step is done or the person hides it (core `first-week.ts`). Settings opens on five tabs, You, Home, Tiles, Linked and About (Guy, 2026-11-08). There is no hub page first. The tabs are five tiles, each in its own hue with its name under it, and the open tab sits on a card outlined in its hue. On wide web the tabs are the left column. Each panel's tile wears its own hue in the tabs (core settingsPanelHue), and stays neutral in a module's settings sheet. You and Linked fold each panel to one row in one group: the panel's tile, its name, its current value (E2) and a chevron. A row opens its panel under itself, and one opens at a time. Home leads with the household's people and invites. Tiles lists every tile with its switch, and a tile's name opens its own settings.

### 13.13 Big launches, crashes and offline (Guy, 2026-11-07)
A big-launch card in What's new sits on the ground under the module's glow, with no card around it: the module's tile, "New in" the module, the title and the body. When the entry has a link, a "Show me" row led by the module's tile opens it. Next stays the one button. The crash screen leads with the Rooftap tile, says the person's data is safe, and keeps its actions in one group: get the fix (or reload on web), try again, and "What we sent", which opens the report. Offline is a small chip at the top of the screen, never a band: it takes no room, so nothing below moves. On web the same chip counts the changes waiting to sync, then says Synced once they land. A change the server refused still shows as an alert, since that one needs the person.

### 13.14 The item sheet (Guy, 2026-11-07)
Every add and edit sheet is one component, `ItemSheet` (packages/ui on the phone, `components/ui/item-sheet.tsx` on web). Its logic is core's `item-sheet.ts`. It follows E1-E4.

- **Band.** The top of the sheet is a band in `--muted` at 50%. It holds the section tile, the heading ("New to-do", "To-do") with one caption line, and the title in the Display step. The title is the sheet's lede (H1). A Hero amount or a count can sit under the title.
- **Quick line.** An add opens on the quick line: the title, and two or three chips on the keyboard for the fields people set most. A chip swaps the keyboard for its editor, in a tray the same height as the keyboard. "More" grows the sheet into the list, and the keyboard stays on the title. Return adds.
- **Title words.** A date, a time or "@name" in the title sets Due, Time or Who as you type ("Cancel Uber One tomorrow", "Rego oct 8 2027", "Call mum friday 5pm", "@sam"). The words stay in the title, lit in `--primary` at 15%, and the chip for that field lights with them. Add takes the words out of the title. Picking that field by hand turns the words back into plain text. Short day names need "on", "this" or "next", and a month alone needs "in" or a year, so "sun cream" and "I may" stay text.
- **List.** One `ListGroup` of `PropertyRow`s. A row shows its value on the right (E2) and opens its editor under itself on a muted inset (E3). One row is open at a time. A three-way choice sits in the row as a segment and never opens. Property rows lead with a neutral tile, because section hues are identity (H2).
- **Editors.** Due: quick dates, a week strip with Earlier, Later and Month. Time: named times, then the wheel. Who: faces to tap. Repeat: the repeat choices as chips, then Custom. Picks fire `tick()`. A pick that is final, such as a person, closes the row.
- **Keyboard.** With the keyboard up, the list takes the space between the band and the keyboard. A tap outside the sheet first puts the keyboard or a tray away, and the sheet settles at the bottom. The next tap outside closes it.
- **Saving.** An add needs Add. An edit has no Save: Done, Esc, the backdrop, a drag and Back all save the changes. An emptied title keeps the old one.
- **Problems.** The Add button stays live. With no title, Add fires `warn()`, nudges the band once (reduced motion: no nudge), draws its bottom edge in `--destructive` and says "Give it a name first" under the title. The message goes as soon as there is text.
- **Drafts.** An add sheet that closes with a title keeps it as a draft for the session, and the next blank add brings it back. No dialog asks first.
- **Desktop.** At 1024px and wider the sheet docks on the right as a panel, and the board stays in view. A line at the foot says which keys add and close.
