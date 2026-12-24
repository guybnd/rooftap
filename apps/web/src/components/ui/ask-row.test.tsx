// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { AskRow } from "./ask-row";

it("asks once and empties the search field, so the page shows its rows again", () => {
  const asked = vi.fn();
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  function Page() {
    const [search, setSearch] = useState(" file my bills ");
    return (
      <>
        <output>{search}</output>
        <AskRow text={search} onAsk={asked} onClear={() => setSearch("")} />
      </>
    );
  }
  act(() => root.render(<Page />));
  act(() => box.querySelector("button")!.click());
  expect(asked.mock.calls).toEqual([["file my bills"]]);
  expect(box.querySelector("output")!.textContent).toBe("");
  expect(box.querySelector("button")).toBeNull();
  act(() => root.unmount());
  box.remove();
});
