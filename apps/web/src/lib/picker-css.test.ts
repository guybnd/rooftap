import { describe, expect, it } from "vitest";
import { pickerCss, pickerThemeCss } from "./picker-css";

// HOUP-726: the picker pick page mock's values (time A). A change here changes the picked look.
describe("picker css", () => {
  it("draws the accent band with an ink outline and a 3px ink drop by day", () => {
    const css = pickerThemeCss("pop-day");
    expect(css).toContain('[data-theme="pop-day"] [data-slot="picker-band"]{background:var(--pop-accent);border:2.5px solid #161616;box-shadow:3px 3px 0px 0px #161616}');
    expect(css).toContain('[data-slot="picker-chip"][aria-checked="true"]{background:var(--pop-accent)');
  });
  it("draws lemon with a pink drop in Vapor and soft coral in Graphite", () => {
    expect(pickerThemeCss("pop-night")).toContain("background:#F7ED6C;border:2.5px solid #1A0B3A;box-shadow:3px 3px 0px 0px #FF7FC0");
    expect(pickerThemeCss("graphite")).toContain("background:#FF7A59;border:0px solid transparent");
  });
  it("leaves Hearth themes on their own classes", () => {
    expect(pickerThemeCss("ember-day")).toBe("");
    expect(pickerCss()).not.toContain('"ember-day"');
  });
});
