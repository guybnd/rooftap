// @vitest-environment jsdom
// Back online: only the offline page loads itself again. The service worker's
// own setting for it reloaded every page, and wiped an open form.
import fs from "node:fs";
import path from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useReloadWhenBack } from "./reload-when-back";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("coming back online", () => {
  const reload = vi.fn();
  let root: Root;
  const Page = () => {
    useReloadWhenBack(reload);
    return null;
  };
  beforeEach(() => {
    reload.mockClear();
    document.body.innerHTML = "<div id='app'></div>";
    root = createRoot(document.getElementById("app")!);
    act(() => root.render(<Page />));
  });
  afterEach(() => act(() => root.unmount()));

  it("no page is reloaded by the service worker (next.config.ts)", () => {
    const config = fs.readFileSync(path.join(process.cwd(), "next.config.ts"), "utf8");
    expect(config).toMatch(/withSerwistInit\(\{[\s\S]*?reloadOnOnline: false/);
  });

  it("the offline page loads the page that was asked for", () => {
    window.dispatchEvent(new Event("online"));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("the offline page stays while a sheet is open over it", () => {
    document.body.insertAdjacentHTML("beforeend", "<div role='dialog'><input /></div>");
    window.dispatchEvent(new Event("online"));
    expect(reload).not.toHaveBeenCalled();
  });
});
