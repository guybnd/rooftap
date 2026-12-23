// Files in public/ are for everyone. One the middleware catches is answered with
// the sign-in page when there is no session: broken pictures on the site's own
// pages, and no picture in a link preview.
import fs from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { config } from "../middleware";
import { PUBLIC_PAGES } from "./public-pages";

const matcher = new RegExp(`^${config.matcher[0]}$`);

it("the middleware leaves every file in public/ alone", () => {
  const dir = path.join(__dirname, "../../public");
  const files = (fs.readdirSync(dir, { recursive: true }) as string[]).filter((file) => fs.statSync(path.join(dir, file)).isFile() && !path.basename(file).startsWith("."));
  expect(files).toContain("landing/og-pop.png");
  expect(files.map((file) => `/${file.split(path.sep).join("/")}`).filter((file) => matcher.test(file))).toEqual([]);
});

it("still sees every page", () => {
  for (const page of ["/", "/landing", "/home", "/icons-of-mine", ...PUBLIC_PAGES]) expect(matcher.test(page), page).toBe(true);
});
