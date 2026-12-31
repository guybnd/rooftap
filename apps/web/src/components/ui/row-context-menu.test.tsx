// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRowContextMenu } from "./row-context-menu";

vi.mock("next/navigation", () => ({ usePathname: () => "/documents" }));

// A touch hold opens this menu while the finger is still down. When the finger
// lifts, browsers send a mousedown and a click, or a contextmenu, for that same
// touch. None of them may close the menu or pick from it (HOUP-1128).
describe("the row menu after a touch hold", () => {
  let container: HTMLDivElement;
  let root: Root;
  const run = vi.fn();
  const press = vi.fn();

  function Row() {
    const { openAt, menu } = useRowContextMenu(() => ({ title: "Car", kind: "Folder", actions: [{ id: "open", label: "Open", group: "open", icon: "open", run }] }));
    return (
      <div onClick={press}>
        <button onClick={() => openAt(20, 20)}>hold</button>
        {menu}
      </div>
    );
  }
  const send = (at: Element, type: string, detail = 1) => act(() => void at.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, detail })));
  const open = () => document.querySelector("[role='menu']");
  const item = () => [...document.querySelectorAll("[role='menu'] button")].find((b) => b.textContent?.includes("Open"))!;

  beforeEach(async () => {
    run.mockClear();
    vi.stubGlobal("requestAnimationFrame", (fn: () => void) => (fn(), 0));
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => root.render(<Row />));
    await act(async () => container.querySelector("button")!.click());
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  it("stays open when the finger that opened it lifts", () => {
    for (const type of ["mousedown", "mouseup", "click", "contextmenu"]) send(document.body, type);
    expect(open()).not.toBeNull();
  });

  it("does not take that finger's click as a pick, and takes the next one", () => {
    send(item(), "click");
    expect(run).not.toHaveBeenCalled();
    send(item(), "pointerdown");
    send(item(), "click");
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("does not press the row it was opened from", () => {
    press.mockClear();
    send(item(), "pointerdown");
    send(item(), "click");
    expect(run).toHaveBeenCalledTimes(1);
    expect(press).not.toHaveBeenCalled();
  });

  it("takes a pick from the keyboard, and closes on a new press outside", () => {
    send(document.body, "pointerdown");
    expect(open()).toBeNull();
    act(() => container.querySelector("button")!.click());
    send(item(), "click", 0);
    expect(run).toHaveBeenCalledTimes(1);
  });

  // A browser gives no focus to a hidden element, and jsdom does not know that, so this looks at how the panel is hidden.
  it("can take the focus the moment it opens, so the arrow keys work", () => {
    act(() => root.unmount());
    const taken: string[] = [];
    const focus = vi.spyOn(HTMLElement.prototype, "focus").mockImplementation(function (this: HTMLElement) {
      if (this.getAttribute("role") === "menu") taken.push(this.style.visibility);
    });
    root = createRoot(container);
    act(() => root.render(<Row />));
    act(() => container.querySelector("button")!.click());
    focus.mockRestore();
    expect(taken).toEqual([""]);
  });
});
