// Helpers both widget looks share: tap targets, glyphs, a tick's payload, money.
import { WIDGET_SNAPSHOT_VERSION, getSection, type WidgetTaskSnapshotItem, type WidgetTodaySnapshot } from '@homeup/core';
import { WIDGET_GLYPHS, type WidgetGlyph } from './widget-glyphs';
import { MONEY_LOCALE } from '@homeup/core';

export const OPEN_HOME_URI = 'mobile://home';
export const OPEN_TASKS_ADD_URI = 'mobile://tasks?add=1';
export const OPEN_GROCERIES_URI = 'mobile://groceries';
export const OPEN_COSTS_URI = 'mobile://costs';

export function openUri(path: string | null): string {
  return path ? `mobile:/${path.startsWith('/') ? path : `/${path}`}` : OPEN_HOME_URI;
}

/** What the widget draws from its snapshot; with none, an empty widget. */
export function widgetPropsOf(snapshot: WidgetTodaySnapshot | null): Pick<WidgetTodaySnapshot, 'items' | 'groceries' | 'summary'> {
  return {
    items: snapshot?.items ?? [],
    groceries: snapshot?.groceries ?? [],
    summary: snapshot?.summary ?? { openTodoCount: 0, toBuyCount: 0, doneTodayCount: 0, budget: null, bills: [], weather: null },
  };
}

export function glyphSvg(glyph: WidgetGlyph, color: string, size: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${WIDGET_GLYPHS[glyph]}</svg>`;
}

/** The row's glyph, as Home's feed picks it (task-row.tsx heroRowIcon, home's appointment rows). */
export function rowGlyph(item: WidgetTaskSnapshotItem): WidgetGlyph {
  if (item.done) return 'check';
  if (item.type === 'appointment') return 'calendar-clock';
  switch (item.section) {
    case 'household':
      return item.type === 'reminder' ? 'alarm-clock' : 'list-todo';
    case 'calendar':
      return 'calendar-days';
    case 'costs':
      return 'wallet';
    case 'documents':
      return 'folder-open';
    case 'checklists':
      return 'list-todo';
    default: {
      // Another module's row (bin night): its section's own glyph, when the widget carries it.
      const iconId = getSection(item.section)?.iconId;
      return iconId && iconId in WIDGET_GLYPHS ? (iconId as WidgetGlyph) : 'layout-grid';
    }
  }
}

/** A tick's payload: the row's id and the state the widget drew it in (widgetTaskHandler's stale-render guard). */
export function toggleTaskData(item: WidgetTaskSnapshotItem) {
  return {
    id: item.id,
    snapshotVersion: WIDGET_SNAPSHOT_VERSION,
    snapshotDone: item.done,
    snapshotSourceUpdatedAt: item.sourceUpdatedAt,
  };
}

export const money = (cents: number, symbol = '$') => symbol + Math.round(cents / 100).toLocaleString(MONEY_LOCALE);
