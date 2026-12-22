// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// HOUP-1064: a file dropped on any page of the web app is added to Documents.
const state = vi.hoisted(() => ({ path: "/home", online: true, enabled: new Set(["documents"]) }));
const push = vi.hoisted(() => vi.fn());
const addNewFiles = vi.hoisted(() => vi.fn(async (a: { files: { filename: string }[] }) => ({ added: a.files.map((f) => ({ id: f.filename })), failed: [] })));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), loading: vi.fn(() => 1), dismiss: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => state.path, useRouter: () => ({ push }) }));
vi.mock("@/lib/data-cache", () => ({ useDataCache: () => ({ group: { id: "g1" }, isOnline: state.online }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/lib/toast", () => ({ toast }));
vi.mock("@homeup/core", async (real) => ({ ...(await real<object>()), addNewFiles, useModules: () => ({ enabled: state.enabled }) }));

import { FileDropHost, useFileDropTarget } from "./file-drop-host";

const pdf = () => new File(["x"], "Policy.pdf", { type: "application/pdf" });
let root: Root;
let box: HTMLElement;

async function fire(type: "dragover" | "drop", files: File[], el: Element = document.body, types = ["Files"]) {
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(e, { dataTransfer: { types, files, dropEffect: "" } });
  await act(async () => void el.dispatchEvent(e));
  return e;
}
const draw = (extra?: React.ReactNode) =>
  act(async () =>
    root.render(
      <>
        <FileDropHost />
        {extra}
      </>
    )
  );

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Object.assign(state, { path: "/home", online: true, enabled: new Set(["documents"]) });
  vi.clearAllMocks();
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
});

describe("a file dropped anywhere in the app", () => {
  it("says where it goes, saves it at once and opens Documents", async () => {
    await draw();
    await fire("dragover", []);
    expect(document.body.textContent).toContain("Drop to add to Documents");
    const e = await fire("drop", [pdf()]);
    expect(e.defaultPrevented).toBe(true);
    expect(document.body.textContent).toBe("");
    expect(push).toHaveBeenCalledWith("/documents");
    expect(addNewFiles).toHaveBeenCalledWith(expect.objectContaining({ groupId: "g1", folderId: null, files: [expect.objectContaining({ filename: "Policy.pdf" })] }));
  });

  it("goes to the page's own place when the page has one", async () => {
    const onFiles = vi.fn();
    const Page = () => (useFileDropTarget("Insurance", onFiles), null);
    await draw(<Page />);
    await fire("dragover", []);
    expect(document.body.textContent).toContain("Drop to add to Insurance");
    await fire("drop", [pdf()]);
    expect(onFiles).toHaveBeenCalledTimes(1);
    expect(addNewFiles).not.toHaveBeenCalled();
    // Leaving the page gives the drop back to Documents.
    await draw();
    await fire("drop", [pdf()]);
    expect(addNewFiles).toHaveBeenCalledTimes(1);
  });

  it("leaves a field that takes the drop itself alone", async () => {
    await draw(<div id="chat" onDragOver={(e) => e.preventDefault()} onDrop={(e) => e.preventDefault()} />);
    const chat = document.getElementById("chat")!;
    await fire("dragover", [], chat);
    expect(document.body.textContent).toBe("");
    await fire("drop", [pdf()], chat);
    expect(addNewFiles).not.toHaveBeenCalled();
  });

  it("keeps an open sheet or form, and says where the file went", async () => {
    await draw(<div role="dialog" />);
    await fire("drop", [pdf()]);
    expect(push).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith("Added to Documents", expect.anything());
  });

  it("a file it can't take changes nothing and says so", async () => {
    await draw();
    await fire("drop", [new File(["x"], "a.zip", { type: "application/zip" })]);
    expect(push).not.toHaveBeenCalled();
    expect(addNewFiles).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledTimes(1);
  });

  it("never lets the browser leave the app, even with Documents off", async () => {
    state.enabled = new Set();
    await draw();
    expect((await fire("drop", [pdf()])).defaultPrevented).toBe(true);
    expect(addNewFiles).not.toHaveBeenCalled();
  });

  it("a picture dragged from the page itself is not a new file", async () => {
    await draw(<img id="pic" alt="" />);
    await act(async () => void document.getElementById("pic")!.dispatchEvent(new Event("dragstart", { bubbles: true })));
    await fire("dragover", []);
    expect(document.body.textContent).toBe("");
    await fire("drop", [pdf()]);
    expect(addNewFiles).not.toHaveBeenCalled();
    // The next drag, from the computer, counts again.
    await fire("drop", [pdf()]);
    expect(addNewFiles).toHaveBeenCalledTimes(1);
  });

  it("offline, says so while the file is held over the page", async () => {
    state.online = false;
    await draw();
    await fire("dragover", []);
    expect(document.body.textContent).toContain("Connect to the internet");
    await fire("drop", [pdf()]);
    expect(addNewFiles).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledTimes(1);
  });

  it("stays put on a half-typed message and in a chat", async () => {
    await draw(<textarea defaultValue="Half a mess" />);
    await fire("drop", [pdf()]);
    state.path = "/assistant";
    await draw();
    await fire("drop", [pdf()]);
    expect(addNewFiles).toHaveBeenCalledTimes(2);
    expect(push).not.toHaveBeenCalled();
  });

  it("a row dragged inside the app is not a file", async () => {
    await draw();
    const e = await fire("dragover", [], document.body, ["text/plain"]);
    expect(e.defaultPrevented).toBe(false);
    expect(document.body.textContent).toBe("");
  });
});
