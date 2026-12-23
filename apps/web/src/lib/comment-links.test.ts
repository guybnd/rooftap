// A comment push links to its item's page with `&comment=<id>` (commentHref in
// supabase/functions/_shared/notify-plans.ts). Each such page, on the web and on
// the phone, mounts <CommentLink>, or the tap opens the list with no comments.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { COMMENT_KINDS, type CommentKind } from "@homeup/core";

const root = path.resolve(__dirname, "../../../..");
const kinds = Object.keys(COMMENT_KINDS) as CommentKind[];

describe.each(kinds)("a comment push on a %s", (kind) => {
  const { path: page } = COMMENT_KINDS[kind];

  it.each([`apps/web/src/app${page}/page.tsx`, `apps/mobile/src/app/(tabs)${page}/index.tsx`])("opens its comments in %s", (file) => {
    expect(existsSync(path.join(root, file)), file).toBe(true);
    const mounted = readFileSync(path.join(root, file), "utf8").includes(`<CommentLink kind="${kind}"`);
    expect(mounted, `${file} mounts <CommentLink kind="${kind}">`).toBe(true);
  });
});

// A comment written from the page itself has no list to call back, so only a
// count that listens (useEntityCommentCount, useEntityCommentCounts) shows it.
describe("a row's comment count", () => {
  it("is read only by the shared hooks, which hear of every change", () => {
    const readers = ["apps/web/src", "apps/mobile/src", "packages/core/src", "packages/ui/src"].flatMap((dir) =>
      readdirSync(path.join(root, dir), { recursive: true, encoding: "utf8" })
        .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
        .map((f) => `${dir}/${f.replaceAll("\\", "/")}`)
        .filter((f) => /\bsummarizeEntityComments(Bulk)?\(/.test(readFileSync(path.join(root, f), "utf8")))
    );
    expect(readers.sort()).toEqual(["packages/core/src/comments.ts", "packages/core/src/data/use-entity-comments.ts"]);
  });
});
