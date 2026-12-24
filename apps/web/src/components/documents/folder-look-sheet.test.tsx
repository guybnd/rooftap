// @vitest-environment jsdom
// HOUP-1127 and HOUP-1128 on the web: the folder card, and the sheet that
// changes a folder's picture and colour.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FOLDER_COLOURS, FOLDER_ICONS, FOLDER_ICON_LABELS, FOLDER_TONES, folderFace } from "@homeup/core";
import { FolderCard } from "@/components/ui/folder-card";
import { FolderLookSheet } from "./folder-look-sheet";

vi.mock("@/components/theme-provider", () => ({ useTheme: () => ({ theme: "pop-night" }) }));

afterEach(cleanup);

describe("the folder card", () => {
  it("says what it is, opens on a click, and is one drawing", () => {
    const onClick = vi.fn();
    const { container } = render(<FolderCard id="f1" name="Car" line="4 files" filled {...folderFace({ name: "Car" })} onClick={onClick} />);
    fireEvent.click(screen.getByRole("button", { name: "Car, folder, 4 files" }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(container.querySelectorAll("svg")).toHaveLength(1);
  });
});

describe("the folder sheet", () => {
  it("offers every picture and every colour, and saves the ones clicked", () => {
    const onSave = vi.fn();
    render(<FolderLookSheet open onOpenChange={() => {}} folder={{ name: "Car", icon: null, color: null }} looks onSave={onSave} />);
    expect(screen.getAllByRole("radio")).toHaveLength(FOLDER_ICONS.length + FOLDER_COLOURS.length);
    fireEvent.click(screen.getByRole("radio", { name: FOLDER_ICON_LABELS.gift }));
    fireEvent.click(screen.getByRole("radio", { name: FOLDER_TONES.mint.label }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledWith({ icon: "gift", colour: "mint" });
  });

  it("asks for the name alone on a server that keeps no looks", () => {
    render(<FolderLookSheet open onOpenChange={() => {}} folder={null} looks={false} onSave={() => {}} />);
    expect(screen.getByLabelText("Folder name")).toBeTruthy();
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
  });

  it("keeps its quiet tiles off the bg-muted class, which Pop turns into full stickers", () => {
    render(<FolderLookSheet open onOpenChange={() => {}} folder={null} looks onSave={() => {}} />);
    for (const tile of screen.getAllByRole("radio")) expect(tile.classList.contains("bg-muted")).toBe(false);
  });

  it("has a name, scrolls in a short window, and puts the focus where the work is", async () => {
    const sheet = (folder: { name: string; icon: null; color: null } | null) => <FolderLookSheet open onOpenChange={() => {}} folder={folder} looks onSave={() => {}} />;
    render(sheet({ name: "Car", icon: null, color: null }));
    expect(screen.getByRole("dialog", { name: "Edit folder" }).classList.contains("overflow-y-auto")).toBe(true);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Edit folder" })));
    cleanup();
    render(sheet(null));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Folder name")));
  });
});
