// @vitest-environment jsdom
// A link that names an item on the page already open (a search hit while
// Insurance is up) opens it each time it is followed, not only the first.
import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ query: "", replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/insurance",
  useSearchParams: () => new URLSearchParams(nav.query),
  useRouter: () => ({ replace: nav.replace }),
}));
nav.replace.mockImplementation((href: string) => void (nav.query = href.split("?")[1] ?? ""));

import { useOpenLink } from "./use-open-link";

it("opens the item once it has loaded, uses the link up, and opens it again the next time", () => {
  const open = vi.fn();
  const page = renderHook(({ loaded }) => useOpenLink("policy", open, () => loaded), { initialProps: { loaded: false } });
  const follow = (query: string, loaded = true) => act(() => ((nav.query = query), page.rerender({ loaded })));
  follow("policy=p1&view=all", false);
  expect(open).not.toHaveBeenCalled();
  follow(nav.query);
  expect(open.mock.calls).toEqual([["p1"]]);
  expect(nav.replace).toHaveBeenCalledWith("/insurance?view=all", { scroll: false });
  follow(nav.query);
  follow("policy=p1");
  expect(open.mock.calls).toEqual([["p1"], ["p1"]]);
});
