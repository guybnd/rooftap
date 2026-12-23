import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PUBLIC_PAGES, isPublicPage } from "./public-pages";

describe("public pages", () => {
  it("counts a page and what is under it, never a longer name", () => {
    expect(isPublicPage("/tiles")).toBe(true);
    expect(isPublicPage("/join/abc")).toBe(true);
    expect(isPublicPage("/tiles-of-mine")).toBe(false);
    expect(isPublicPage("/home")).toBe(false);
    expect(isPublicPage("/")).toBe(false);
  });

  it("lists only pages that exist", () => {
    const app = join(__dirname, "../app");
    for (const page of PUBLIC_PAGES) {
      expect(existsSync(join(app, page)) || existsSync(join(app, "(auth)", page)), page).toBe(true);
    }
  });
});
