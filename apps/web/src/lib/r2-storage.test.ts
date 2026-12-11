import { describe, expect, it } from "vitest";
import { groupIdFromPath, isPathInGroup } from "./r2-storage";

const G1 = "11111111-1111-4111-8111-111111111111";
const G2 = "22222222-2222-4222-8222-222222222222";

describe("groupIdFromPath", () => {
  it("reads the household from a normal document path", () => {
    expect(groupIdFromPath(`${G1}/aaaa/bbbb-Lease 2026.pdf`)).toBe(G1);
    expect(groupIdFromPath(`${G1}/a.pdf`)).toBe(G1);
  });

  // Each of these becomes "../" once a URL parser reads it, so a service-role
  // download or delete would reach another household's file.
  it.each([
    `${G1}/%2e%2e/${G2}/x.pdf`,
    `${G1}/%2E%2E/${G2}/x.pdf`,
    `${G1}/.%2e/${G2}/x.pdf`,
    `${G1}/%2e./${G2}/x.pdf`,
    `${G1}/.\t./${G2}/x.pdf`,
    `${G1}/..\n/${G2}/x.pdf`,
    `${G1}/..\\${G2}/x.pdf`,
    `${G1}/../${G2}/x.pdf`,
    `${G1}/./x.pdf`,
    `${G1}//x.pdf`,
    `${G1}/x.pdf?y`,
    `${G1}/x.pdf#y`,
    `/${G1}/x.pdf`,
    `${G1}`,
    `${G1}/`,
    `not-a-uuid/x.pdf`,
  ])("refuses %j", (path) => {
    expect(groupIdFromPath(path)).toBeNull();
  });

  it("isPathInGroup checks the household too", () => {
    expect(isPathInGroup(`${G1}/a.pdf`, G1)).toBe(true);
    expect(isPathInGroup(`${G2}/a.pdf`, G1)).toBe(false);
    expect(isPathInGroup(null, G1)).toBe(false);
  });
});
