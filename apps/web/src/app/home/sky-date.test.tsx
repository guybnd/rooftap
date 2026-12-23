// @vitest-environment jsdom
// The date under "to do today" follows the household's region (HOUP-1146).
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { setAppLocaleRegion } from "@homeup/core";
import { PopHeaderDate } from "./sky";

afterEach(() => {
  cleanup();
  setAppLocaleRegion(null);
});

it.each([
  ["AU", "Fri, 11 Dec"],
  ["US", "Fri, Dec 11"],
])("a home in %s reads %s", (region, label) => {
  setAppLocaleRegion(region);
  render(<PopHeaderDate now={new Date(2026, 11, 11, 9)} />);
  expect(screen.getByText(label)).toBeTruthy();
});
