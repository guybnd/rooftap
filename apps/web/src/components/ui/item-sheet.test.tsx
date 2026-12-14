// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useEffect, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ItemSheet, PropertyGroup, PropertyRow, PropertyRows } from "./item-sheet";

// The item sheet's flow (Hearth §13.14): an add opens on the quick line, a
// chip opens its tray, More grows the list, and an edit saves on Done.
describe("ItemSheet", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const button = (name: string) =>
    Array.from(document.querySelectorAll("button")).find((b) => (b.getAttribute("aria-label") ?? b.textContent) === name);

  async function render(mode: "add" | "edit", onSubmit = vi.fn(), titleText = "") {
    await act(async () => {
      root.render(
        <ItemSheet
          open
          onOpenChange={() => {}}
          mode={mode}
          heading="New to-do"
          onTitleChange={() => {}}
          title={titleText}
          titleMarks={titleText ? [{ start: 9, end: 17 }] : undefined}
          titlePlaceholder="What needs doing?"
          quickFields={[{ id: "due", label: "Today", trayLabel: "Due", editor: <p>due editor</p> }]}
          onSubmit={onSubmit}
          submitLabel="Add to-do"
        >
          <PropertyRows>
            <PropertyGroup>
              <PropertyRow id="due" leading={null} label="Due" value="Today">
                <p>row editor</p>
              </PropertyRow>
            </PropertyGroup>
          </PropertyRows>
        </ItemSheet>
      );
    });
    return onSubmit;
  }

  it("adds from the quick line and opens a chip's tray", async () => {
    const onSubmit = await render("add");
    expect(document.body.textContent).not.toContain("row editor");
    await act(async () => button("Today")!.click());
    expect(document.body.textContent).toContain("due editor");
    await act(async () => button("Add to-do")!.click());
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("grows into the list with More, and a row opens in place", async () => {
    await render("add");
    await act(async () => button("More")!.click());
    await act(async () => new Promise<void>((r) => requestAnimationFrame(() => r())));
    expect(document.activeElement?.getAttribute("aria-label")).toBe("New to-do");
    const row = Array.from(document.querySelectorAll("button")).find((b) => b.textContent?.startsWith("Due"))!;
    expect(row.getAttribute("aria-expanded")).toBe("false");
    await act(async () => row.click());
    expect(row.getAttribute("aria-expanded")).toBe("true");
    expect(document.body.textContent).toContain("row editor");
  });

  it("opens an edit on the list and saves on Done", async () => {
    const onSubmit = await render("edit");
    expect(button("More")).toBeUndefined();
    await act(async () => button("Done")!.click());
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("lights the words in the title that set a field", async () => {
    await render("add", vi.fn(), "Bins out tomorrow");
    const marks = Array.from(document.querySelectorAll("[data-title-word]"));
    expect(marks.map((m) => m.textContent)).toEqual(["tomorrow"]);
  });

  it("pops a word that lights while typing, then settles it into its pill", async () => {
    vi.useFakeTimers();
    try {
      await render("add", vi.fn(), "Bins out");
      await render("add", vi.fn(), "Bins out tomorrow");
      const mark = () => document.querySelector("[data-title-word]")!;
      expect(mark().className).toContain("word-pop-fill");
      expect(document.querySelector("textarea")!.className).toContain("text-transparent");
      await act(async () => vi.advanceTimersByTime(1000));
      expect(mark().className).not.toContain("word-pop-fill");
      expect(mark().className).toContain("bg-primary/15");
      expect(document.querySelector("textarea")!.className).not.toContain("text-transparent");
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not pop words already lit when the sheet opens", async () => {
    await render("add", vi.fn(), "Bins out tomorrow");
    expect(document.querySelector("[data-title-word]")!.className).not.toContain("word-pop-fill");
  });
});

// HOUP-926 (S3): a row whose value loads after it mounts (Updates, Files) must not move to
// "Not set" on its first empty frame: a move remounts it, the remount reloads it, and so on.
describe("PropertyRows set-first", () => {
  it("keeps a loading row in place and mounts it once", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    let mounts = 0;
    let finish: () => void = () => {};
    function LoadingRow() {
      const [state, setState] = useState({ loading: true, count: 0 });
      useEffect(() => {
        mounts += 1;
        finish = () => setState({ loading: false, count: 2 });
      }, []);
      return <PropertyRow id="updates" leading={null} label="Updates" value={String(state.count)} valueSet={state.count > 0} pending={state.loading} />;
    }
    await act(async () => {
      root.render(
        <PropertyRows>
          <PropertyGroup>
            <PropertyRow id="repeat" leading={null} label="Repeat" value="Never" valueSet={false} />
            <LoadingRow />
          </PropertyGroup>
        </PropertyRows>
      );
    });
    const notSet = () => container.querySelector('[data-slot="property-not-set"]')?.textContent ?? "";
    expect(notSet()).toContain("Repeat");
    expect(notSet()).not.toContain("Updates");
    await act(async () => finish());
    expect(notSet()).not.toContain("Updates");
    expect(mounts).toBe(1);
    act(() => root.unmount());
    container.remove();
  });
});
