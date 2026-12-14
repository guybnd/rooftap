// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LIST_TITLE_LINES } from "@homeup/core";
import { ListItemTitle, ListItemTitleText } from "./list-item";

// HOUP-924, Guy's pick T2: a row title wraps to two lines, then ends in "...".
describe("ListItemTitle", () => {
  let container: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("shows two lines of a title", () => {
    expect(LIST_TITLE_LINES).toBe(2);
  });

  it("clamps plain text to the shared line count", () => {
    act(() => root.render(<ListItemTitle>Mail the apartment agents about the keys and the deposit</ListItemTitle>));
    const words = container.querySelector<HTMLElement>('[data-slot="list-item-title-text"]');
    expect(words?.textContent).toBe("Mail the apartment agents about the keys and the deposit");
    expect(words?.style.webkitLineClamp).toBe(String(LIST_TITLE_LINES));
    expect(words?.className).toContain("whitespace-normal");
  });

  it("wraps a title built from several bits of text", () => {
    const n = 3;
    act(() => root.render(<ListItemTitle>{n} things to buy</ListItemTitle>));
    expect(container.querySelector('[data-slot="list-item-title-text"]')?.textContent).toBe("3 things to buy");
  });

  it("leaves a row's own title elements alone", () => {
    act(() =>
      root.render(
        <ListItemTitle>
          <ListItemTitleText>Rent tax</ListItemTitleText>
          <i data-testid="mark" />
        </ListItemTitle>
      )
    );
    expect(container.querySelectorAll('[data-slot="list-item-title-text"]').length).toBe(1);
    expect(container.querySelector('[data-testid="mark"]')).not.toBeNull();
  });
});
