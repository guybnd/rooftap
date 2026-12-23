// @vitest-environment jsdom
// A row's swipe runs its action only on a clear, finished pull past the shared line (HOUP-1163).
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POP_PEEL_FOLD, SWIPE_INTENT } from "@homeup/core";

const theme = vi.hoisted(() => ({ id: "ember-day" }));
vi.mock("@/components/theme-provider", () => ({ useTheme: () => ({ theme: theme.id }) }));

import { SwipeActions } from "./swipe-actions";

const cfg = { bg: "", activeBg: "", icon: null, label: "Act" };

describe("SwipeActions (web)", () => {
  let container: HTMLDivElement;
  let root: Root;
  let log: string[];
  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame", "performance", "Date"] });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    log = [];
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  const draw = () =>
    act(() =>
      root.render(
        <SwipeActions onSwipeRight={() => log.push("done")} onSwipeLeft={() => log.push("snooze")} right={cfg} left={cfg}>
          <p onClick={() => log.push("open")}>Row</p>
          <button onClick={() => log.push("tick")}>Tick</button>
        </SwipeActions>
      )
    );
  /** Moves through `steps` (from where the finger landed), then ends with `end`. */
  const drag = (steps: [number, number][], end: "pointerup" | "pointercancel" = "pointerup") => {
    const row = container.querySelector("p")!;
    const card = row.parentElement!;
    card.setPointerCapture = card.releasePointerCapture = () => {};
    const fire = (type: string, x: number, y: number) =>
      act(() => void row.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 300 + x, clientY: 300 + y, buttons: 1 })));
    fire("pointerdown", 0, 0);
    for (const [x, y] of steps) fire("pointermove", x, y);
    const [x, y] = steps[steps.length - 1];
    fire(end, x, y);
    act(() => void vi.advanceTimersByTime(4000));
  };
  const far = SWIPE_INTENT.armPx;

  for (const id of ["ember-day", "pop-day"]) {
    describe(id, () => {
      beforeEach(() => {
        theme.id = id;
        draw();
      });
      it("runs past the line", () => {
        drag([[-20, 0], [-far, 0]]);
        expect(log).toEqual(["snooze"]);
        drag([[20, 0], [far, 0]]);
        expect(log).toEqual(["snooze", "done"]);
      });
      it("runs nothing short of the line, however fast", () => {
        drag([[-20, 0], [-(far - 4), 0]]);
        drag([[far - 4, 0]]);
        expect(log).toEqual([]);
      });
      it("leaves a slanted drag to the page's scroll, also when it turns sideways later", () => {
        drag([[-9, 12], [-far - 30, 40]]);
        // A mouse clicks where it is let go: the drag's own click opens nothing.
        act(() => container.querySelector("p")!.click());
        expect(log).toEqual([]);
      });
      it("takes a tap on the row's button right after a short pull that ended with no click", () => {
        drag([[-20, 0], [-(far - 4), 0]]);
        const tick = container.querySelector("button")!;
        act(() => void tick.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true })));
        act(() => tick.click());
        expect(log).toEqual(["tick"]);
      });
      it("runs nothing when the browser takes the touch away", () => {
        drag([[-20, 0], [-far - 10, 0]], "pointercancel");
        expect(log).toEqual([]);
      });
    });
  }

  it("Pop shows the first command before it arms", () => {
    expect(POP_PEEL_FOLD.showPx).toBeLessThan(POP_PEEL_FOLD.armPx);
  });
});
