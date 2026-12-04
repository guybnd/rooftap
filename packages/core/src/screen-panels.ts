// Dashboard panels a person can choose (Guy, 2026-12-04: "configurable panels
// to select what user wants to see"). A screen lists its panels once, in their
// default order. Each person keeps their own order and the panels they turned
// off, per screen, in user_settings.screen_panels. Every panel starts on, and
// a panel left out only hides a view: it never changes a total.

export interface ScreenPanel {
  id: string;
  label: string;
  /** On a wide screen: 'full' spans the row, 'half' pairs with the next half panel. */
  width?: 'full' | 'half';
  /** Always shown, only moved: a list of lines that count toward a total is never hidden. */
  keep?: boolean;
}

export interface PanelPref {
  order?: string[];
  hidden?: string[];
}

export type ScreenPanelsPrefs = Record<string, PanelPref>;

export interface ArrangedPanel extends ScreenPanel {
  shown: boolean;
}

/** The stored value, or an empty choice when it is missing or malformed. */
export function readScreenPanels(stored: unknown): ScreenPanelsPrefs {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return {};
  const out: ScreenPanelsPrefs = {};
  for (const [screen, raw] of Object.entries(stored as Record<string, unknown>)) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as { order?: unknown; hidden?: unknown };
    const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : undefined);
    out[screen] = { order: strings(r.order), hidden: strings(r.hidden) };
  }
  return out;
}

/**
 * Every panel in the person's order, each marked shown or not. Panels the
 * stored order does not name (new since the person last chose) keep their
 * default place after the panel that comes before them by default.
 */
export function arrangePanels(panels: readonly ScreenPanel[], pref: PanelPref | undefined): ArrangedPanel[] {
  const hidden = new Set(pref?.hidden ?? []);
  const known = new Set(panels.map((p) => p.id));
  const order = (pref?.order ?? []).filter((id, i, a) => known.has(id) && a.indexOf(id) === i);
  const result = order.map((id) => panels.find((p) => p.id === id)!);
  panels.forEach((p, i) => {
    if (order.includes(p.id)) return;
    const before = panels[i - 1];
    const at = before ? result.findIndex((x) => x.id === before.id) : -1;
    result.splice(at + 1, 0, p);
  });
  return result.map((p) => ({ ...p, shown: p.keep || !hidden.has(p.id) }));
}

/** Turns a panel on or off. */
export function togglePanel(panels: readonly ScreenPanel[], pref: PanelPref | undefined, id: string): PanelPref {
  const arranged = arrangePanels(panels, pref);
  const hidden = new Set(arranged.filter((p) => !p.shown).map((p) => p.id));
  if (panels.find((p) => p.id === id)?.keep) return { order: arranged.map((p) => p.id), hidden: [...hidden] };
  if (hidden.has(id)) hidden.delete(id);
  else hidden.add(id);
  return { order: arranged.map((p) => p.id), hidden: [...hidden] };
}

/** Moves a panel one place up (-1) or down (+1). */
export function movePanel(panels: readonly ScreenPanel[], pref: PanelPref | undefined, id: string, step: -1 | 1): PanelPref {
  const arranged = arrangePanels(panels, pref);
  const ids = arranged.map((p) => p.id);
  const i = ids.indexOf(id);
  const j = i + step;
  if (i < 0 || j < 0 || j >= ids.length) return { order: ids, hidden: arranged.filter((p) => !p.shown).map((p) => p.id) };
  [ids[i], ids[j]] = [ids[j], ids[i]];
  return { order: ids, hidden: arranged.filter((p) => !p.shown).map((p) => p.id) };
}

/** The panels to draw, in order, with each half panel paired to the next half panel for wide screens. */
export function panelRows(arranged: readonly ArrangedPanel[]): ArrangedPanel[][] {
  const rows: ArrangedPanel[][] = [];
  for (const p of arranged) {
    if (!p.shown) continue;
    const last = rows[rows.length - 1];
    if (p.width === 'half' && last && last.length === 1 && last[0].width === 'half') last.push(p);
    else rows.push([p]);
  }
  return rows;
}
