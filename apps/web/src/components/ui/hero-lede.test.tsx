// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HeroLede, isWordValue, ledeTextCh, wordValueStyle } from "./hero-lede";

// Hearth §8 "Hero roll": a number that changes rolls; words just show.
describe("HeroLede", () => {
  let container: HTMLDivElement;
  let root: Root;
  const animate = vi.fn((_frames: Keyframe[], _opts?: KeyframeAnimationOptions) => ({ cancel() {}, onfinish: null }));

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    (HTMLElement.prototype as unknown as { animate: unknown }).animate = animate;
    animate.mockClear();
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    delete (HTMLElement.prototype as unknown as { animate?: unknown }).animate;
  });

  const render = (value: string | number) => act(() => root.render(<HeroLede value={value} label="left" />));

  it("rolls the old number away under the new one", () => {
    render(3);
    expect(animate).not.toHaveBeenCalled();
    render(2);
    expect(container.querySelector("h1")!.textContent).toContain("2");
    expect(container.querySelector("[aria-hidden]")!.textContent).toBe("3");
    // The new number drops in from above while the old one falls away.
    expect(animate).toHaveBeenCalledTimes(2);
    expect(animate.mock.calls[0][0]).toEqual([{ transform: "translateY(-100%)" }, { transform: "translateY(0)" }]);
  });

  it("just shows a change to words", () => {
    render(1);
    render("All clear");
    expect(animate).not.toHaveBeenCalled();
    expect(container.querySelector("[aria-hidden]")).toBeNull();
  });

  // HOUP-809: at phone width "Tomorrow" pushed Edit off screen and Shopper's label was cut to "at a…".
  it("lets the actions wrap to their own row and scales a word value", () => {
    act(() => root.render(<HeroLede layout="inline" value="Tomorrow" label="next collection" caption="Recycling" trailing={<button type="button">Edit</button>} />));
    const head = container.firstElementChild as HTMLElement;
    expect(head.className).toContain("flex-wrap");
    const actions = container.querySelector("button")!.parentElement!;
    // The actions are the head's own flex child, not a grid cell beside the label.
    expect(actions.parentElement).toBe(head);
  });

  it("tells a word from a count or an amount", () => {
    expect(isWordValue("Tomorrow")).toBe(true);
    expect(isWordValue("12")).toBe(false);
    expect(isWordValue("$259")).toBe(false);
    expect(isWordValue(3)).toBe(false);
    expect(isWordValue("3 left")).toBe(false);
  });

  it("keeps room for the words on two lines, never less than the longest word", () => {
    expect(ledeTextCh("to buy", "12 have")).toBe(4);
    expect(ledeTextCh("at a good price now", "6 watching · 1 hit your target")).toBe(12);
    expect(ledeTextCh("next collection", undefined)).toBe(10);
    expect(ledeTextCh("matching a very long search people typed", undefined)).toBe(14);
  });

  // HOUP-817: "Wednesday" in Pop at 360 px pushed its words off screen; a longer word gets a smaller size.
  it("sizes a word by its length, at most half the head", () => {
    expect(wordValueStyle("Wednesday").fontSize).toBe("clamp(1.5rem, calc(50cqi / 5.94), 4rem)");
    expect(wordValueStyle("Today").fontSize).toBe("clamp(1.5rem, calc(50cqi / 3.30), 4rem)");
  });
});
