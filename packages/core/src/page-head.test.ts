import { describe, expect, it } from 'vitest';
import { PAGE_HEAD, pageHeadFade, pageHeadFoot, pageHeadGone, pageHeadLabelEnd, pageHeadLine, pageHeadMove, pageHeadProgress, pageHeadRange, type PageHeadContext, type PageHeadPlace } from './page-head';

// The mock: a page with a 36 px status bar above it, the number at 16, 76 (62 px tall), its word beside it, a row of buttons at 32.
const status = 36;
const num: PageHeadPlace = { x: 16, y: 112, width: 40, height: 62 };
const label: PageHeadPlace = { x: 66, y: 142, width: 48, height: 32 };
const actions: PageHeadPlace = { x: 230, y: 52, width: 166, height: 36 };
const ctx: PageHeadContext = { status, num, actionsX: actions.x };

describe('page head', () => {
  it('moves nothing at rest', () => {
    for (const [part, place] of [['num', num], ['label', label], ['actions', actions], ['fade', label]] as const) {
      expect(pageHeadMove(part, 0, place, ctx)).toMatchObject({ scale: 1, opacity: 1 });
      expect(Math.abs(pageHeadMove(part, 0, place, ctx).x) + Math.abs(pageHeadMove(part, 0, place, ctx).y)).toBe(0);
    }
  });

  it("folds over the number's foot and 4 px more, following the scroll", () => {
    const range = pageHeadRange(num, status);
    expect(range).toBe(76 + 62 + 4);
    expect(pageHeadProgress(-20, range)).toBe(0);
    expect(pageHeadProgress(range / 2, range)).toBe(0.5);
    expect(pageHeadProgress(range * 3, range)).toBe(1);
  });

  it('never folds without a number', () => {
    const none = { x: 0, y: 0, width: 0, height: 0 };
    expect(pageHeadProgress(500, pageHeadRange(none, status))).toBe(0);
  });

  it("lands each part where the mock's ends", () => {
    const n = pageHeadMove('num', 1, num, ctx);
    expect(n.scale).toBeCloseTo(0.44);
    expect(num.x + n.x).toBe(26);
    expect(num.y + n.y - status).toBeCloseTo((56 - 62 * 0.44) / 2);
    const l = pageHeadMove('label', 1, label, ctx);
    expect(label.x + l.x).toBeCloseTo(16 + 10 + 40 * 0.44 + 8);
    expect(label.y + l.y - status).toBe(16);
    expect(l.scale).toBe(1);
    const a = pageHeadMove('actions', 1, actions, ctx);
    expect(actions.y + a.y - status).toBe(10);
  });

  it('takes the ground from 24 px under the number to the 56 px bar', () => {
    expect(pageHeadFoot(0, num, status, 260)).toBe(112 + 62 + 24);
    expect(pageHeadFoot(1, num, status, 260)).toBe(36 + 56);
  });

  it('never starts the ground over the page\'s first block', () => {
    // Costs: the month's bar starts 8 px under the number.
    const pageTop = 112 + 62 + 8;
    expect(pageHeadFoot(0, num, status, pageTop)).toBe(pageTop);
    expect(pageHeadFoot(1, num, status, pageTop)).toBe(36 + 56);
  });

  it('fades the caption by 30% and brings the line in over the last quarter', () => {
    expect(pageHeadFade(0.15)).toBeCloseTo(0.5);
    expect(pageHeadFade(0.3)).toBe(0);
    expect(pageHeadLine(0.75)).toBe(0);
    expect(pageHeadLine(0.875)).toBeCloseTo(0.5);
    expect(pageHeadLine(1)).toBe(1);
  });

  it('shrinks a long label to the room before the buttons, and fades one that cannot fit', () => {
    const long = { ...label, width: 200 };
    const end = pageHeadLabelEnd(long, ctx);
    expect(end.fits).toBe(true);
    expect(end.x + long.width * end.scale).toBeCloseTo(ctx.actionsX - PAGE_HEAD.fit.endGapPx);
    const tooLong = { ...label, width: 400 };
    expect(pageHeadLabelEnd(tooLong, ctx).fits).toBe(false);
    expect(pageHeadMove('label', 0.3, tooLong, ctx).opacity).toBe(0);
    expect(pageHeadGone('label', 0.3, tooLong, ctx)).toBe(true);
    expect(pageHeadGone('label', 1, label, ctx)).toBe(false);
    expect(pageHeadGone('fade', 0.3, label, ctx)).toBe(true);
  });

  it('stands a two-line label in the middle of the bar', () => {
    const two = { ...label, height: 48 };
    const m = pageHeadMove('label', 1, two, ctx);
    const top = two.y + m.y - status;
    expect(top).toBeCloseTo(PAGE_HEAD.barPx - top - two.height * m.scale);
    expect(top).toBeGreaterThanOrEqual(PAGE_HEAD.tall.edgePx);
  });

  it('fades buttons as wide as the page, so the number keeps its room', () => {
    const full = { ...ctx, actionsX: 30 };
    expect(pageHeadMove('actions', 0.3, actions, full).opacity).toBe(0);
    expect(pageHeadGone('actions', 0.3, actions, full)).toBe(true);
    expect(pageHeadGone('actions', 1, actions, ctx)).toBe(false);
  });

  it('never slides a part from the row under the number across it', () => {
    const row = { x: 16, y: num.y + num.height + 8, width: 200, height: 40 };
    const narrow = { ...ctx, actionsX: 412 - 16 - row.width };
    for (const p of [0.3, 0.5, 0.7]) {
      expect(pageHeadMove('actions', p, row, narrow).opacity).toBe(0);
      expect(pageHeadGone('actions', p, row, narrow)).toBe(true);
    }
    const end = pageHeadMove('actions', 1, row, narrow);
    expect(end).toEqual({ x: narrow.actionsX - row.x, y: status + 8 - row.y, scale: 1, opacity: 1 });
    expect(pageHeadGone('actions', 1, row, narrow)).toBe(false);
    // Buttons at the right end of that row cross nothing: they go straight up.
    const right = { ...row, x: narrow.actionsX };
    expect(pageHeadMove('actions', 0.5, right, narrow)).toMatchObject({ x: 0, opacity: 1 });
  });
});
