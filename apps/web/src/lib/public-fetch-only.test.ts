// A link that came from a person, a file or a model is opened only through
// public-fetch.ts, which connects to public addresses alone (HOUP-1075).
// Every other server fetch goes to a service this list names, whose address
// comes from our own code or the operator's settings. A new file that calls
// fetch, or one more use in a listed file, fails here: open the link with
// fetchPublic, or, when the address is ours, add it with where it comes from.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(__dirname, "../../../..");

/** Server files that use fetch themselves: how often, and where the address comes from. */
const OWN_ADDRESS: Record<string, [number, string]> = {
  "app/api/event-forecast/route.ts": [1, "Open-Meteo"],
  "app/api/shopper/refresh/route.ts": [1, "this server"],
  "app/api/weather/route.ts": [1, "Open-Meteo"],
  "lib/ai/providers.ts": [2, "the AI providers"],
  "lib/app-release.ts": [2, "GitHub releases, handed to gateways/github.ts"],
  "lib/assistant/home-assistant.ts": [1, "the household's Home Assistant: publicDial on the hosted server, its own network when self-hosted"],
  "lib/assistant/llm.ts": [1, "the AI providers"],
  "lib/assistant/telegram.ts": [1, "Telegram"],
  "lib/crash-reports.ts": [1, "the official server"],
  "lib/demo-account/reset.ts": [1, "this server's own database"],
  "lib/files/store.ts": [1, "the operator's file store"],
  "lib/gateways/github.ts": [1, "GitHub"],
  "lib/gateways/maps.ts": [4, "Mapbox"],
  "lib/gateways/overpass.ts": [1, "OpenStreetMap"],
  "lib/gateways/web-search.ts": [3, "the search providers"],
  "lib/google-calendar.ts": [9, "Google"],
  "lib/push.ts": [2, "Expo, and browser push services through publicHttpsAgent"],
  "lib/r2-storage.ts": [3, "the operator's file store"],
  "lib/server-update.ts": [1, "GitHub releases, handed to gateways/github.ts"],
  "lib/shopper/lookup.ts": [1, "the price sources, from their manifests"],
  "lib/up-bank.ts": [1, "Up Bank"],
};

/** How often a server file reaches for a way out: `fetch` in any form, or a Node client. */
function waysOut(file: string): number {
  const src = readFileSync(path.join(repoRoot, file), "utf8");
  if (/^\s*['"]use client['"]/.test(src)) return 0;
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true);
  const clients = /^(node:)?https?$|^undici$|^axios$|^web-push$/;
  let found = 0;
  const visit = (node: ts.Node) => {
    if (ts.isTypeNode(node)) return;
    if (ts.isIdentifier(node) && node.text === "fetch") {
      const p = node.parent;
      const global = ts.isPropertyAccessExpression(p) && p.name === node && ts.isIdentifier(p.expression) && /^(globalThis|global)$/.test(p.expression.text);
      const name = (ts.isPropertyAccessExpression(p) && p.name === node && !global)
        || ((ts.isPropertyAssignment(p) || ts.isMethodDeclaration(p) || ts.isFunctionDeclaration(p) || ts.isPropertySignature(p)) && p.name === node);
      // `fetch(...)` to one of the app's own /api paths stays home.
      const target = ts.isCallExpression(p) && p.expression === node ? p.arguments[0] : undefined;
      const own = target && (ts.isStringLiteral(target) || ts.isNoSubstitutionTemplateLiteral(target)) && target.text.startsWith("/");
      if (!name && !own) found++;
    }
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier) && clients.test(node.moduleSpecifier.text)) found++;
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && ts.isStringLiteral(node.arguments[0]) && clients.test(node.arguments[0].text)) found++;
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

describe("links from outside", () => {
  it("are opened only through public-fetch", () => {
    const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "apps/web/src"], { cwd: repoRoot, encoding: "utf8" })
      .split("\n")
      .filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f) && f !== "apps/web/src/lib/public-fetch.ts");
    const found = Object.fromEntries(files.map((f) => [f.replace("apps/web/src/", ""), waysOut(f)] as const).filter(([, n]) => n > 0));
    const known = Object.fromEntries(Object.entries(OWN_ADDRESS).map(([f, [n]]) => [f, n]));
    expect(found, "Open a link from outside with fetchPublic (lib/public-fetch.ts)").toEqual(known);
  });
});
