// @vitest-environment jsdom
// A tag push on a cost or a Setup item opened the page with no comments, and a
// second tap on the same push opened nothing.
import { act, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { closeCommentsSheet, getCommentsSheet } from "@homeup/core";

const nav = vi.hoisted(() => ({ query: "" }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/costs",
  useSearchParams: () => new URLSearchParams(nav.query),
  useRouter: () => ({ replace: (href: string) => void (nav.query = href.split("?")[1] ?? "") }),
}));

import { CommentLink } from "./comment-link";

afterEach(() => closeCommentsSheet());

it("opens the item's comments once it has loaded, and again each time the link is followed", () => {
  const items = [{ id: "c1", name: "Internet" }];
  nav.query = "focus=c1&comment=cm-1";
  const page = render(<CommentLink kind="cost" items={[]} />);
  expect(getCommentsSheet()).toBeNull();
  const draw = () => act(() => page.rerender(<CommentLink kind="cost" items={items} />));
  draw();
  expect(getCommentsSheet()).toMatchObject({ kind: "cost", entityId: "c1", title: "Internet", highlightId: "cm-1" });
  expect(nav.query).toBe("focus=c1");
  act(() => closeCommentsSheet());
  draw();
  expect(getCommentsSheet()).toBeNull();
  nav.query = "focus=c1&comment=cm-1";
  draw();
  expect(getCommentsSheet()?.highlightId).toBe("cm-1");
});
