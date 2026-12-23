// @vitest-environment jsdom
// HOUP-1128 on the web: what a click, a hold, the menu, Show all and a dropped
// file do on the folder cards.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DocumentFolder } from "@homeup/core";
import { LONG_PRESS_MS } from "@/hooks/use-long-press";
import { DOC_DRAG_TYPE } from "./document-drop";
import { FolderCards } from "./folder-cards";

vi.mock("@/components/theme-provider", () => ({ useTheme: () => ({ theme: "pop-night" }) }));
vi.mock("next/navigation", () => ({ usePathname: () => "/documents" }));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const some = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `f${i}`, name: `Folder ${i}`, parent_id: null }) as DocumentFolder);

function show(over: Partial<React.ComponentProps<typeof FolderCards>> = {}, count = 2) {
  const on = { onOpen: vi.fn(), onEdit: vi.fn(), onMove: vi.fn(), onDelete: vi.fn(), onDropDocument: vi.fn() };
  const folders = some(count);
  const props = { shown: folders, folders, documents: [], myFiles: 0, leavingKey: null, receivingId: null, newFolderId: null, folderToShow: { current: null }, ...on, ...over };
  return { ...on, ...render(<FolderCards {...props} />) };
}
const card = (i: number) => screen.getByRole("button", { name: `Folder ${i}, folder, Empty` });

describe("the folder cards", () => {
  it("open on a click, and give their menu from the button", () => {
    const { onOpen, onDelete } = show();
    fireEvent.click(card(1));
    expect(onOpen).toHaveBeenCalledWith("f1");
    vi.stubGlobal("requestAnimationFrame", (fn: () => void) => (fn(), 0));
    fireEvent.click(screen.getByRole("button", { name: "Folder 1 actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete folder" }), { detail: 0 });
    vi.unstubAllGlobals();
    expect(onDelete).toHaveBeenCalledWith("f1");
  });

  it("give their menu on a touch hold, and the lift does not open the folder", () => {
    vi.useFakeTimers();
    const { onOpen } = show();
    fireEvent.pointerDown(card(0), { pointerType: "touch" });
    act(() => void vi.advanceTimersByTime(LONG_PRESS_MS));
    expect(screen.getByRole("menu", { name: "Folder 0" })).toBeTruthy();
    fireEvent.click(card(0));
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("keep the rest behind Show all, but never a folder someone just made", () => {
    show({}, 12);
    expect(screen.queryByRole("button", { name: /^Folder 11, folder/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show all 12 folders" }));
    expect(card(11)).toBeTruthy();
    cleanup();
    const seen: Element[] = [];
    Element.prototype.scrollIntoView = function () {
      seen.push(this);
    };
    const folderToShow = { current: "f11" as string | null };
    show({ newFolderId: "f11", folderToShow }, 12);
    // It also comes into view: New folder is there far down the page.
    expect(seen).toEqual([card(11).closest("[data-folder]")]);
    // Once: back on this level later, the page stays where it is.
    cleanup();
    show({ newFolderId: "f11", folderToShow }, 12);
    expect(card(11)).toBeTruthy();
    expect(seen).toHaveLength(1);
  });

  it("take a dropped file, and show it with an outline (a ring loses to the card's own shadow)", () => {
    const { onDropDocument } = show();
    const dataTransfer = { types: [DOC_DRAG_TYPE], getData: () => "doc-1", dropEffect: "" };
    fireEvent.dragOver(card(0), { dataTransfer });
    expect(card(0).className).toContain("outline-primary");
    expect(card(0).className).not.toMatch(/\bring-2\b/);
    fireEvent.drop(card(0), { dataTransfer });
    expect(onDropDocument).toHaveBeenCalledWith("doc-1", "f0");
    expect(card(0).className).not.toContain("outline-primary");
  });

  it("give My files no menu and no drop", () => {
    const { onDropDocument } = show({ myFiles: 2 });
    const mine = screen.getByRole("button", { name: /^My files, only you/ });
    expect(screen.queryByRole("button", { name: "My files actions" })).toBeNull();
    fireEvent.drop(mine, { dataTransfer: { types: [DOC_DRAG_TYPE], getData: () => "doc-1" } });
    expect(onDropDocument).not.toHaveBeenCalled();
  });
});
