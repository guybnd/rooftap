// A setting that picks one of a few is the shared SegmentedControl (or the
// list form, SettingsChoiceRow), on web and phone. A hand-made row of pills
// drew the picked one flat and pale in Pop, the weakest thing in its row.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ASK_AGAIN_OPTIONS } from "@homeup/core";

const WEB = __dirname;
const PHONE = path.join(__dirname, "../../../mobile/src/features/settings");
const files = [
  ...fs.readdirSync(WEB).filter((f) => /(settings|preferences|choices)\.tsx$/.test(f)).map((f) => path.join(WEB, f)),
  ...(fs.readdirSync(PHONE, { recursive: true }) as string[]).filter((f) => /\.tsx$/.test(f)).map((f) => path.join(PHONE, f)),
];

describe("settings that pick one of a few", () => {
  it("never draw their own pills", () => {
    expect(files.length).toBeGreaterThan(20);
    // The shared parts themselves live in settings-panel.tsx, which is where a radio may be made.
    const handMade = files.filter((f) => !f.endsWith("settings-panel.tsx") && /(?:role|accessibilityRole)=\{?["']radio["']/.test(fs.readFileSync(f, "utf8")));
    expect(handMade.map((f) => path.basename(f)), "use SegmentedControl or SettingsChoiceRow").toEqual([]);
  });

  it("the wait before a subscription is asked about again is one of four", () => {
    expect(ASK_AGAIN_OPTIONS).toEqual([
      { value: "1", label: "1 month" },
      { value: "3", label: "3 months" },
      { value: "6", label: "6 months" },
      { value: "12", label: "1 year" },
    ]);
  });
});
