// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { NOT_FOUND } from "@homeup/core/src/not-found";
import NotFound from "./not-found";

afterEach(cleanup);

it("an unknown address says so and offers a way back", () => {
  render(<NotFound />);
  expect(screen.getByRole("heading", { name: NOT_FOUND.title })).toBeTruthy();
  expect(screen.getByRole("link", { name: NOT_FOUND.action }).getAttribute("href")).toBe("/home");
});
