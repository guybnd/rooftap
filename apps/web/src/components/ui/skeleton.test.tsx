// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SKELETON } from "@homeup/core";
import { SkeletonPage } from "./skeleton";

// HOUP-719, Guy's picks "skel" A and "swap" A: the loading shape shows only
// after SKELETON.showAfterMs, and the content that replaces it lands.
describe("SkeletonPage", () => {
  let container: HTMLDivElement;
  let root: Root;
  const animate = vi.fn((_frames: Keyframe[], _opts?: KeyframeAnimationOptions) => ({ cancel() {}, onfinish: null }));

  beforeEach(() => {
    vi.useFakeTimers();
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement("div");
    container.className = "route-transition-region";
    document.body.appendChild(container);
    root = createRoot(container);
    HTMLElement.prototype.animate = animate as unknown as HTMLElement["animate"];
    // jsdom lays nothing out: give every block a box on screen.
    HTMLElement.prototype.getBoundingClientRect = () => ({ top: 10, bottom: 60, left: 0, right: 300, width: 300, height: 50, x: 0, y: 10, toJSON() {} });
    animate.mockClear();
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  it("shows nothing before the delay, then the ghost Hero and list", () => {
    act(() => root.render(<SkeletonPage />));
    expect(container.querySelector('[aria-label="Loading"]')).toBeNull();
    act(() => vi.advanceTimersByTime(SKELETON.showAfterMs));
    expect(container.querySelector('[aria-label="Loading"]')).not.toBeNull();
    expect(container.querySelectorAll(".skeleton-breath").length).toBe(SKELETON.rows + 1);
  });

  it("lands the content that replaces it", async () => {
    act(() => root.render(<SkeletonPage />));
    act(() => vi.advanceTimersByTime(SKELETON.showAfterMs));
    await act(async () => root.render(<div className="card">Milk 2L</div>));
    expect(animate).toHaveBeenCalled();
  });

  it("does not move a quick load that never showed the shape", async () => {
    act(() => root.render(<SkeletonPage />));
    await act(async () => root.render(<div className="card">Milk 2L</div>));
    expect(animate).not.toHaveBeenCalled();
  });
});
