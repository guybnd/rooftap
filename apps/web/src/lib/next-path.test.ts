import { describe, expect, it } from "vitest";
import { safeNextPath } from "./next-path";

describe("safeNextPath", () => {
  it("keeps a same-site path", () => {
    expect(safeNextPath("/tasks?x=1#y")).toBe("/tasks?x=1#y");
    expect(safeNextPath("/join/abc")).toBe("/join/abc");
  });

  it.each(["//evil.com", "/\\evil.com", "/\t/evil.com", "/\n/evil.com", "/\r/evil.com", "https://evil.com", "evil.com", "", null])(
    "sends %j home",
    (next) => {
      expect(safeNextPath(next)).toBe("/");
    },
  );
});
