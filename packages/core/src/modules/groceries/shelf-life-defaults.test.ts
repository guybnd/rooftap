import { describe, expect, it } from "vitest";
import { SHELF_LIFE_DEFAULTS, canonicalizeItemName, formatRebuyInterval, lookupDefault } from "./shelf-life-defaults";

describe("formatRebuyInterval", () => {
  it("returns null for null input", () => {
    expect(formatRebuyInterval(null)).toBeNull();
  });

  it.each([
    [0, "0d"],
    [6, "6d"],
    [7, "1w"],
    [10, "1w"],
    [29, "4w"],
    [30, "1mo"],
    [45, "2mo"],
    [364, "12mo"],
    [365, "1y"],
    [400, "1y"],
  ])("formats %i days as %s", (days, expected) => {
    expect(formatRebuyInterval(days)).toBe(expected);
  });
});

// lookupDefault reads a precomputed index and a per-name cache instead of canonicalising every default
// on every call. Same answers as the scan it replaced.
describe("lookupDefault", () => {
  const scan = (name: string) => {
    const target = canonicalizeItemName(name);
    if (!target) return null;
    for (const entry of SHELF_LIFE_DEFAULTS) if (canonicalizeItemName(entry.name) === target) return entry;
    if (target.length < 4) return null;
    for (const entry of SHELF_LIFE_DEFAULTS) {
      const key = canonicalizeItemName(entry.name);
      if (key.length < 4) continue;
      if (target.includes(key) || key.includes(target)) return entry;
    }
    return null;
  };

  it("matches the scan for every default name and a spread of typed names", () => {
    const names = [
      ...SHELF_LIFE_DEFAULTS.map((d) => d.name),
      ...SHELF_LIFE_DEFAULTS.map((d) => `${d.name.toUpperCase()}s`),
      "", "  ", "ice", "rice", "Potatoes", "sweet potatoes", "organic free range eggs", "chicken thighs",
      "toilet", "xyz unknown thing", "berries", "hummus",
    ];
    for (const name of names) {
      expect(lookupDefault(name), name).toBe(scan(name));
      // A second call comes from the cache and gives the same entry.
      expect(lookupDefault(name), name).toBe(scan(name));
    }
  });
});
