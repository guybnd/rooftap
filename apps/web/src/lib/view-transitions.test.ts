// @vitest-environment jsdom
// HOUP-783: a page reached without the bar (a Home tile, a row's link,
// search) arrives the way a bar tap brings it in. Before, only the bar's
// transition ran the arrive, so those pages snapped in.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { arriveOnPageChange } from "./view-transitions";

let animate: ReturnType<typeof vi.fn>;

beforeEach(() => {
  document.body.innerHTML = `<main class="route-transition-region"><section>One</section><section>Two</section></main>`;
  animate = vi.fn();
  // jsdom lays nothing out: give every element a box on screen.
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const i = [...(this.parentElement?.children ?? [])].indexOf(this);
    return { top: i * 60, bottom: i * 60 + 50, left: 0, right: 300, width: 300, height: 50, x: 0, y: i * 60, toJSON: () => ({}) } as DOMRect;
  });
  (HTMLElement.prototype as unknown as { animate: unknown }).animate = animate;
});
afterEach(() => {
  vi.restoreAllMocks();
  delete document.documentElement.dataset.navTransition;
});

describe("a page change without the bar (HOUP-783)", () => {
  it("cascades the new page in, and not the first page or a move inside one section", () => {
    arriveOnPageChange("/home");
    expect(animate).not.toHaveBeenCalled();
    arriveOnPageChange("/costs");
    expect(animate).toHaveBeenCalled();
    animate.mockClear();
    arriveOnPageChange("/costs/bills");
    expect(animate).not.toHaveBeenCalled();
  });

  it("leaves a page to the transition that brought it in", () => {
    arriveOnPageChange("/tasks");
    animate.mockClear();
    document.documentElement.dataset.navTransition = "shift-forward";
    arriveOnPageChange("/groceries");
    expect(animate).not.toHaveBeenCalled();
  });
});
