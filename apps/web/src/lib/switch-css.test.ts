import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { switchCss, switchThemeCss } from "./switch-css";

describe("switch css (HOUP-695)", () => {
  it("Pop by day fills on with the page accent and sinks 2 px onto its drop", () => {
    const css = switchThemeCss("pop-day");
    expect(css).toContain('[data-theme="pop-day"] [data-slot="switch"][aria-checked="true"]{background:var(--pop-accent)');
    expect(css).toContain("transform:translate(2px,2px)");
    expect(css).toContain("transform:translateX(35px)");
    // The track sits in a 76 by 36 box, the same as the phone's.
    expect(css).toContain("margin:8px 10px 8px 6px");
  });

  it("Vapor sinks 3 px and Graphite scales", () => {
    expect(switchThemeCss("pop-night")).toContain("transform:translate(3px,3px)");
    expect(switchThemeCss("graphite")).toContain("transform:scale(0.96)");
  });

  it("leaves the Hearth themes alone", () => {
    expect(switchThemeCss("ember-day")).toBe("");
    expect(switchCss()).not.toContain('"ember-day"');
  });
});

// One switch on web: a screen that draws its own on/off track drifts from the theme (HOUP-695 found one).
describe("the Switch markup", () => {
  it("never carries a bare bg-primary class, which Pop styles as a sticker button with its own press", () => {
    const src = readFileSync(join(__dirname, "../components/ui/switch.tsx"), "utf8");
    expect(src).not.toMatch(/["' ]bg-primary["' ]/);
  });
});

describe("one Switch", () => {
  const roots = [join(__dirname, ".."), join(__dirname, "../../../mobile/src")];
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (p.endsWith(".tsx") && !p.split(sep).join("/").endsWith("components/ui/switch.tsx")) files.push(p);
    }
  };
  roots.forEach(walk);

  it("no screen hand-rolls a switch track", () => {
    const offenders = files.filter((f) => {
      const src = readFileSync(f, "utf8");
      return /(role|accessibilityRole)="switch"/.test(src) && /rounded-full/.test(src) && /bg-white/.test(src) && /h-5 w-9|h-4 w-4 rounded-full bg-white/.test(src);
    });
    expect(offenders).toEqual([]);
  });
});
