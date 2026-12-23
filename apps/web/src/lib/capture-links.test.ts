// The Capture sheet's cells that add on another page go to core CAPTURE_LINKS on
// the web and on the phone. The phone's Event cell once had its own address, and
// opened the Calendar with no form.
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

const root = path.resolve(__dirname, "../../../..");

it.each(["apps/web", "apps/mobile"])("%s's Capture cells take their pages from core", (app) => {
  const source = readFileSync(path.join(root, app, "src/components/capture/capture-sheet.tsx"), "utf8");
  const cells = source.slice(source.indexOf("const launcherActions"), source.indexOf("const enabledActions"));
  expect(cells).toContain("CAPTURE_LINKS.event");
  expect(cells.match(/navigateTo\(\s*["'`].*/g) ?? []).toEqual([]);
});
