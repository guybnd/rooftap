// @vitest-environment jsdom
// HOUP-1103, Guy's picks: a list of three levels, nothing chosen at the
// start, and Allow off until one is.
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ConnectChoices } from "./connect-choices";

afterEach(cleanup);

const allow = () => screen.getByRole("button", { name: "Allow" }) as HTMLButtonElement;
const sent = (form: HTMLFormElement) => new FormData(form).get("access");

describe("the connect screen", () => {
  it("starts with nothing chosen and Allow off, and Cancel still works", () => {
    const { container } = render(<form><ConnectChoices /></form>);
    const rows = screen.getAllByRole("radio");
    expect(rows.map((r) => r.textContent)).toEqual([
      "Read onlySees your lists, plans, costs and files. Changes nothing.",
      "Read and add filesAlso adds files to Documents. Changes nothing else.",
      "Full accessAlso adds, changes and deletes, like you can.",
    ]);
    expect(rows.every((r) => r.getAttribute("aria-checked") === "false")).toBe(true);
    expect(allow().disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Cancel" }) as HTMLButtonElement).disabled).toBe(false);
    expect(sent(container.querySelector("form")!)).toBeNull();
  });

  it("sends the level that was tapped last", () => {
    const { container } = render(<form><ConnectChoices /></form>);
    fireEvent.click(screen.getByRole("radio", { name: /^Full access/ }));
    fireEvent.click(screen.getByRole("radio", { name: /^Read and add files/ }));
    expect(allow().disabled).toBe(false);
    expect(screen.getAllByRole("radio").filter((r) => r.getAttribute("aria-checked") === "true")).toHaveLength(1);
    expect(sent(container.querySelector("form")!)).toBe("files");
  });
});
