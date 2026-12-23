// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PAGE_HEAD, pageHeadRange } from "@homeup/core";

let phone = true;
let long = 2000;
vi.mock("@/lib/desktop-layout", () => ({ DESKTOP_MIN_WIDTH: 768, useMediaQuery: () => phone }));
vi.mock("@/components/theme-provider", () => ({ useTheme: () => ({ theme: "pop-day" }) }));
vi.mock("@/components/ui/graffiti", () => ({ useGraffitiOn: () => false }));

const { PageHead } = await import("./page-head");

// Where each part sits in the head at rest. jsdom has no layout, so the test gives it one.
const NUM = { x: 0, y: 40, width: 90, height: 64 };
const PLACES: Record<string, typeof NUM> = {
  num: NUM,
  label: { x: 100, y: 78, width: 120, height: 20 },
  fade: { x: 0, y: 110, width: 200, height: 18 },
  actions: { x: 288, y: 0, width: 80, height: 36 },
};
const TOP = 16;
const rect = (p: typeof NUM) => ({ ...p, left: p.x, top: p.y, right: p.x + p.width, bottom: p.y + p.height, toJSON() {} }) as DOMRect;

describe("PageHead on web", () => {
  let scroller: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    phone = true;
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    scroller = document.createElement("div");
    scroller.style.overflowY = "auto";
    document.body.appendChild(scroller);
    long = 2000;
    Object.defineProperty(scroller, "scrollHeight", { get: () => long });
    Object.defineProperty(scroller, "clientHeight", { get: () => 800 });
    const column = document.createElement("div");
    scroller.appendChild(column);
    root = createRoot(column);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const part = this.getAttribute("data-head-part");
      if (part && PLACES[part]) return rect(PLACES[part]);
      if (this === scroller) return rect({ x: 0, y: -TOP, width: 400, height: 800 });
      return rect({ x: 0, y: 0, width: 368, height: 130 });
    });
  });
  afterEach(() => {
    act(() => root.unmount());
    scroller.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const render = () => act(() => root.render(<PageHead value={12} label="to buy" caption="3 shops" actions={<button>Add</button>} />));
  const part = (name: string) => scroller.querySelector<HTMLElement>(`[data-head-part="${name}"]`)!;
  const scrollTo = (y: number) => {
    scroller.scrollTop = y;
    scroller.dispatchEvent(new Event("scroll"));
  };
  const scale = (name: string) => Number(/scale\((.+)\)/.exec(part(name).style.transform)![1]);
  const range = pageHeadRange(NUM, -TOP);

  it("moves nothing at rest", () => {
    render();
    for (const name of Object.keys(PLACES)) expect(part(name).style.transform).toBe("");
    expect(scroller.querySelector<HTMLElement>('[data-slot="page-head"]')!.style.position).toBe("sticky");
  });

  it("folds with the scroll into the slim bar", () => {
    render();
    scrollTo(range);
    expect(scale("num")).toBeCloseTo(PAGE_HEAD.num.scale);
    expect(scale("actions")).toBe(1);
    expect(part("fade").style.visibility).toBe("hidden");
    expect(scroller.querySelector<HTMLElement>('[data-slot="head-ground"]')!.style.height).toBe(`${PAGE_HEAD.barPx}px`);
    scrollTo(0);
    expect(part("num").style.transform).toBe("");
    expect(part("fade").style.visibility).toBe("");
  });

  it("keeps what the page scrolls to clear of the bar", () => {
    render();
    const room = parseInt(scroller.style.scrollPaddingTop);
    expect(room).toBeGreaterThan(PAGE_HEAD.barPx);
    // The bar's own buttons stand in that room, so a focus on one must not scroll the page.
    expect(scroller.querySelector('[data-slot="page-head"]')!.className).toContain(`:scroll-mt-[-${room}px]`);
    phone = false;
    render();
    expect(scroller.style.scrollPaddingTop).toBe("");
  });

  it("scrolls away on a page too short to finish the fold", () => {
    long = 800 + range - 10;
    render();
    scrollTo(range - 10);
    expect(part("actions").style.visibility).toBe("");
    expect(part("num").style.transform).toBe("");
    expect(scroller.querySelector<HTMLElement>('[data-slot="page-head"]')!.style.position).toBe("");
    // The rows load: the head folds again.
    long = 2000;
    scrollTo(range);
    expect(scale("num")).toBeCloseTo(PAGE_HEAD.num.scale);
  });

  it("goes back to the top from the bar", () => {
    render();
    const back = scroller.querySelector<HTMLElement>('[aria-label="Back to the top"]')!;
    expect(back.style.display).toBe("none");
    scrollTo(range);
    expect(back.style.display).toBe("");
    window.matchMedia = (() => ({ matches: true })) as unknown as typeof window.matchMedia;
    const to = vi.fn();
    scroller.scrollTo = to as unknown as typeof scroller.scrollTo;
    act(() => back.click());
    expect(to).toHaveBeenCalledWith({ top: 0, behavior: "auto" });
  });

  it("is a plain lede on a wide screen", () => {
    phone = false;
    render();
    scrollTo(range);
    expect(part("num").style.transform).toBe("");
    expect(scroller.querySelector('[data-slot="head-ground"]')).toBeNull();
  });
});
