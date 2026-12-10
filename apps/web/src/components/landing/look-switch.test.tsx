// @vitest-environment jsdom
// HOUP-800: the site opens in Pop, keeps the visitor's pick, and the live
// demo follows the look the page wears.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LookDemoLink } from "./look-parts";
import { LookSwitch } from "./look-switch";
import { SITE_LOOK_KEY } from "./site-look";
import { siteLookBootScript } from "./site-look-context";
import { SitePage } from "./site-page";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const DEMO = "/demo/?live=1&theme=pop-day";
let host: HTMLDivElement;
let root: Root;

function mount() {
  act(() => {
    root.render(
      <SitePage>
        <LookSwitch />
        <LookDemoLink href={DEMO}>Demo</LookDemoLink>
      </SitePage>,
    );
  });
}
const page = () => host.querySelector("[data-site-look]")!;
const demo = () => host.querySelector("a")!.getAttribute("href");
const radio = (name: string) => [...host.querySelectorAll('[role="radio"]')].find((r) => r.textContent?.includes(name)) as HTMLElement;

beforeEach(() => {
  localStorage.clear();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("site look switch", () => {
  it("a first visit opens in Pop with the Pop demo", () => {
    mount();
    expect(page().getAttribute("data-site-look")).toBe("pop");
    expect(radio("Pop").getAttribute("aria-checked")).toBe("true");
    expect(demo()).toBe(DEMO);
  });

  it("a pick is kept and the demo follows it", () => {
    mount();
    act(() => radio("Graphite").click());
    expect(page().getAttribute("data-site-look")).toBe("graphite");
    expect(localStorage.getItem(SITE_LOOK_KEY)).toBe("graphite");
    expect(demo()).toBe("/demo/?live=1&theme=graphite");
  });

  it("a returning visitor gets their stored pick", () => {
    localStorage.setItem(SITE_LOOK_KEY, "graphite");
    mount();
    expect(page().getAttribute("data-site-look")).toBe("graphite");
    expect(radio("Graphite").getAttribute("aria-checked")).toBe("true");
    expect(demo()).toBe("/demo/?live=1&theme=graphite");
  });

  it("a stored value that names no look opens in Pop", () => {
    localStorage.setItem(SITE_LOOK_KEY, "toString");
    mount();
    expect(page().getAttribute("data-site-look")).toBe("pop");
  });

  it("the boot script puts a stored pick on the root before the page renders, and points pictures at its folder", () => {
    localStorage.setItem(SITE_LOOK_KEY, "graphite");
    const rootEl = document.createElement("div");
    rootEl.setAttribute("data-site-look", "pop");
    const script = document.createElement("script");
    rootEl.appendChild(script);
    document.body.appendChild(rootEl);
    Object.defineProperty(document, "currentScript", { value: script, configurable: true });
    new Function(siteLookBootScript())();
    expect(rootEl.getAttribute("data-site-look")).toBe("graphite");
    const img = document.createElement("img");
    img.setAttribute("src", "landing/screens/home.webp");
    rootEl.appendChild(img);
    document.dispatchEvent(new Event("DOMContentLoaded"));
    expect(img.getAttribute("src")).toBe("landing/screens/graphite/home.webp");
    Object.defineProperty(document, "currentScript", { value: null, configurable: true });
    rootEl.remove();
  });
});
