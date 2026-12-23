// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";
import { SegmentedControl } from "./segmented-control";

const VIEWS = [
  { value: "setup", label: "Setting up" },
  { value: "care", label: "Care" },
];
let box: HTMLDivElement;
let root: Root;
beforeEach(() => {
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
});
const page = (value: string, name = "Setup view") => {
  const control = <SegmentedControl options={VIEWS} value={value} onChange={() => {}} ariaLabel={name} />;
  // Each view holds the switch in a place of its own, so React builds it again.
  act(() => root.render(value === "care" ? <section>{control}</section> : <main>{control}</main>));
};
const radio = (label: string) => [...box.querySelectorAll("button")].find((b) => b.textContent === label)!;

it("keeps the keyboard's place when its page draws it again in another view", () => {
  page("setup");
  radio("Care").focus();
  page("care");
  expect(document.activeElement).toBe(radio("Care"));
});

it("takes no focus it did not have, and none from another control", () => {
  page("setup");
  page("care");
  expect(document.activeElement).toBe(document.body);
  radio("Care").focus();
  page("setup", "Another switch");
  expect(document.activeElement).toBe(document.body);
});

it("still keeps it when another switch is drawn first in the new view", () => {
  page("setup");
  radio("Care").focus();
  act(() =>
    root.render(
      <section>
        <SegmentedControl options={[{ value: "a", label: "A" }]} value="a" onChange={() => {}} ariaLabel="Another switch" />
        <SegmentedControl options={VIEWS} value="care" onChange={() => {}} ariaLabel="Setup view" />
      </section>,
    ),
  );
  expect(document.activeElement).toBe(radio("Care"));
});
