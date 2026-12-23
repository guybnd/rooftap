import { describe, expect, it } from "vitest";
import { UnknownOutcomeError, outcomeUnknown } from "./unknown-outcome";

const withCode = (message: string, code: unknown) => Object.assign(new Error(message), { code });

describe("outcomeUnknown", () => {
  it.each([
    ["a timeout", new DOMException("The operation was aborted due to timeout", "TimeoutError")],
    ["a dropped connection", new TypeError("fetch failed", { cause: withCode("read ECONNRESET", "ECONNRESET") })],
    ["a database call that got no answer", new Error("TypeError: fetch failed")],
    ["an MCP request that ran out of time", withCode("MCP error -32001: Request timed out", -32001)],
    ["a gateway that lost the answer", withCode("Streamable HTTP error", 504)],
    ["one already read as unknown", new UnknownOutcomeError("Home Assistant didn't answer")],
  ])("is true for %s", (_, err) => expect(outcomeUnknown(err)).toBe(true));

  it.each([
    ["a refusal", new Error("That person is not in this household")],
    ["a server that was never reached", new TypeError("fetch failed", { cause: withCode("connect ECONNREFUSED 127.0.0.1:1", "ECONNREFUSED") })],
    ["a statement the database took back", new Error("canceling statement due to statement timeout")],
    ["an MCP error answer", withCode("MCP error -32602: Invalid params", -32602)],
    ["nothing", undefined],
  ])("is false for %s", (_, err) => expect(outcomeUnknown(err)).toBe(false));
});
