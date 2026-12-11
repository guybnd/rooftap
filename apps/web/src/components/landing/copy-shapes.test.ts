import { describe, expect, it } from "vitest";
import { COMPARE } from "./content";
import { CHAIN_STORIES, TOGETHER_STORIES, STORIES } from "./stories";

// Guy (Dec 10): "Stop saying x that x, a thing that things." A headline or
// chip says what a person wants, the way a person says it. The facts go in
// the small steps. The prose lint checks grammar, not these shapes, so this
// test bans them in every story title and chip.
const SLOP: readonly [RegExp, string][] = [
  [/^(an?|the)\s[\w' -]+?\sthat\s/i, "a <thing> that <does>"],
  [/^\w+s\sthat\s/i, "<things> that <do>"],
  [/\b(becomes?|turns? into)\b/i, "<X> becomes <Y>"],
  [/^(\w+\s){0,2}\w+\sto\s(\w+\s){0,2}\w+\sto\s\w+$/i, "<X> to <Y> to <Z>"],
  [/\s(→|->)\s/, "<X> → <Y>"],
  [/\bkept\s(a\s)?(secret|safe|private|close|quiet|hidden)\b/i, "<noun> kept <adjective>"],
  [/^it\s(\w+s|can|will)\b/i, "It <does>"],
  [/^(an?|the)\s[\w' -]+?\s(reminds|logs|knows|fills|tells|notices|reads|writes)\b/i, "a <thing> <does>"],
];

const lines = [
  ...[...CHAIN_STORIES, ...TOGETHER_STORIES].map((s) => s.name),
  ...[...STORIES, ...CHAIN_STORIES, ...TOGETHER_STORIES].flatMap((s) => s.steps.map((st) => st.title)),
  // The Work together step names too (HOUP-877).
  ...TOGETHER_STORIES.flatMap((s) => s.steps.flatMap((st) => st.features.map((f) => f.name))),
  ...COMPARE.map(([, , rooftap]) => rooftap),
];

describe("landing headlines", () => {
  it.each(lines)("%s has no slop shape", (line) => {
    const hit = SLOP.find(([re]) => re.test(line));
    expect(hit?.[1] ?? null).toBeNull();
  });

  it("catches the shapes it bans", () => {
    for (const bad of ["A warranty that reminds you", "A dated list becomes a to-do", "Dinner to list to budget", "A birthday kept secret", "It notices what is running low", "A shopping list logs what it cost", "Dinner → list → budget", "Documents that remind you before they expire."]) {
      expect(SLOP.some(([re]) => re.test(bad)), bad).toBe(true);
    }
  });

  it("lets plain lines with two to's pass", () => {
    for (const ok of ["Add it to the list to buy later", "Go to bed on time to wake up"]) {
      expect(SLOP.some(([re]) => re.test(ok)), ok).toBe(false);
    }
  });

  it("keeps use case chips to one or two words", () => {
    for (const s of CHAIN_STORIES) expect(s.name.split(" ").length, s.name).toBeLessThanOrEqual(2);
  });
});
