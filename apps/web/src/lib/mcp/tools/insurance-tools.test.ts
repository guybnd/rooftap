import { describe, expect, it } from "vitest";
import { MCP_TOOL_BY_NAME } from "@homeup/core";
import { insuranceTools } from "./insurance-tools";

describe("insurance tools", () => {
  it("registers every tool under the insurance module", () => {
    const tools = insuranceTools({ admin: {} as never, userId: "u", groupId: null, enabled: new Set() });
    expect(tools.map((t) => t.name).sort()).toEqual(["add_insurance_policy", "get_insurance_policies", "log_insurance_quote", "update_insurance_policy"]);
    for (const t of tools) expect(MCP_TOOL_BY_NAME[t.name]?.module).toBe("insurance");
  });

  it("answers an empty list with no household", async () => {
    const [get] = insuranceTools({ admin: {} as never, userId: "u", groupId: null, enabled: new Set() });
    const result = await get.handler({});
    expect(JSON.parse(result.content[0].text)).toEqual({ policies: [] });
  });
});
