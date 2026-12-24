// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LIST_ROWS, LIST_TITLE_LINES, setFocusReveal } from "@homeup/core";
import { ListGroup, ListItem, ListItemTitle, ListItemTitleText } from "./list-item";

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

// HOUP-1030 (speed rule 3): a long list card shows LIST_ROWS rows, then "Show N more items".
describe("ListGroup cap", () => {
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

  const rows = (n: number) => Array.from({ length: n }, (_, i) => <ListItem key={i}>{`Row ${i}`}</ListItem>);
  const shown = () => (container.textContent?.match(/Row \d+/g) ?? []).length;

  it("shows every row of a short list, with no Show more", () => {
    act(() => root.render(<ListGroup>{rows(LIST_ROWS)}</ListGroup>));
    expect(shown()).toBe(LIST_ROWS);
    expect(container.textContent).not.toMatch(/Show \d+ more/);
  });

  it("cuts a long list and shows the rest on Show more", () => {
    act(() => root.render(<ListGroup>{rows(LIST_ROWS + 7)}</ListGroup>));
    expect(shown()).toBe(LIST_ROWS);
    const more = [...container.querySelectorAll("button")].find((b) => b.textContent?.includes("Show 7 more items"));
    expect(more).toBeTruthy();
    act(() => more!.click());
    expect(shown()).toBe(LIST_ROWS + 7);
    expect(container.textContent).not.toMatch(/Show \d+ more/);
  });

  it("takes its own cap, or none", () => {
    act(() => root.render(<ListGroup cap={3}>{rows(5)}</ListGroup>));
    expect(shown()).toBe(3);
    expect(container.textContent).toContain("Show 2 more items");
    act(() => root.render(<ListGroup cap={false}>{rows(LIST_ROWS + 5)}</ListGroup>));
    expect(shown()).toBe(LIST_ROWS + 5);
  });

  it("keeps its footer row under Show more, and out of the count (HOUP-1038)", () => {
    act(() => root.render(<ListGroup cap={3} footer={<ListItem>Add card</ListItem>}>{rows(5)}</ListGroup>));
    expect(container.textContent).toMatch(/Row 2Show 2 more itemsAdd card$/);
  });

  it("shows a row just added past the cut, and still offers the rest", () => {
    const fresh = <ListItem key="new">Row new</ListItem>;
    act(() => root.render(<ListGroup keep={new Set(["new"])}>{[...rows(LIST_ROWS + 3), fresh]}</ListGroup>));
    expect(container.textContent).toContain("Row new");
    expect(shown()).toBe(LIST_ROWS);
    expect(container.textContent).toContain("Show 3 more items");
  });

  it("shows every row while a focus link opens, and keeps them after", () => {
    act(() => root.render(<ListGroup>{rows(LIST_ROWS + 4)}</ListGroup>));
    expect(shown()).toBe(LIST_ROWS);
    act(() => setFocusReveal("row-28"));
    expect(shown()).toBe(LIST_ROWS + 4);
    act(() => setFocusReveal(null));
    expect(shown()).toBe(LIST_ROWS + 4);
  });

  it("keeps each row mounted when the list grows past the cap", () => {
    act(() => root.render(<ListGroup>{rows(LIST_ROWS)}</ListGroup>));
    const first = container.querySelector('[data-slot="list-item"]');
    act(() => root.render(<ListGroup>{rows(LIST_ROWS + 1)}</ListGroup>));
    expect(container.querySelector('[data-slot="list-item"]')).toBe(first);
  });
});
