// Smoke test for the landing page's live demo (landing-static/demo with
// ?live=1): builds it, serves the build, opens every page people can reach
// and walks the Shopper and Scout taps. It fails on any page error or on a
// page that renders nothing (the black screen a crash leaves). Then it does a
// few things a person does: adds a grocery from Home and from Groceries,
// checks the item is still there after moving away, and opens a row menu.
//
//   npm run smoke:demo -w apps/web
//
// With --shots it takes pictures of the named pages instead, at phone and
// desktop width, to look at a change or to compare two branches:
//
//   npm run smoke:demo -w apps/web -- --shots /tasks,/costs --out /tmp/after
//   ... --theme pop:light,pop:dark   the looks to shoot (these two by default)
// Each picture holds the whole page, top to bottom, up to 5000 px.
//
// Needs Playwright with Chromium, like landing-screens.mjs.
import { spawnSync } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const web = resolve(here, "..");
const dist = join(web, "landing-static/demo/dist");

// The pages the live demo can open (landing-static/demo/scenes.tsx LIVE_PAGES).
const PAGES = [
  "/home",
  "/groceries",
  "/groceries/shelf-life",
  "/calendar",
  "/recipes",
  "/costs",
  "/documents",
  "/checklists",
  "/tasks",
  "/shopper",
  "/shopper/w-vacuum",
  "/shopper/scout/scout-tv",
  "/shopper/scout/scout-mw",
  "/rewards",
  "/insurance",
  "/health",
  "/setup",
  "/homesearch",
  "/assistant",
  "/settings",
];

const option = (name) => {
  const at = process.argv.indexOf(name);
  if (at < 0) return null;
  const value = process.argv[at + 1];
  if (!value || value.startsWith("--")) throw new Error(`${name} needs a value`);
  return value;
};
const list = (value) => value.split(",").map((v) => v.trim()).filter(Boolean);
const shots = option("--shots") && list(option("--shots"));
// npm runs this in apps/web, so a relative folder is read from where the person typed the command.
const out = shots && resolve(process.env.INIT_CWD ?? ".", option("--out") ?? "demo-shots");
const themes = list(option("--theme") ?? "pop:light,pop:dark");

async function loadPlaywright() {
  const candidates = [process.env.PLAYWRIGHT_MODULE, "playwright", "playwright-core", "/opt/node-tools/node_modules/playwright-core/index.mjs"].filter(Boolean);
  for (const c of candidates) {
    try {
      return await import(c);
    } catch {
      /* next */
    }
  }
  throw new Error("Playwright not found: npm i -D playwright, or set PLAYWRIGHT_MODULE");
}

function build() {
  const r = spawnSync("npx", ["vite", "build", "--config", "landing-static/demo/vite.config.mjs"], { cwd: web, stdio: "inherit", shell: process.platform === "win32" });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".png": "image/png" };
function serve() {
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
    let file = join(dist, path === "/" ? "index.html" : path);
    if (!existsSync(file) || statSync(file).isDirectory()) file = join(dist, "index.html");
    res.setHeader("content-type", TYPES[extname(file)] ?? "application/octet-stream");
    createReadStream(file).pipe(res);
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok({ server, port: server.address().port })));
}

if (!process.argv.includes("--no-build")) build();
const { chromium } = await loadPlaywright();
const { server, port } = await serve();
const browser = await chromium.launch(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {});
const failures = [];

async function open(width, theme = "ember-night") {
  const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: shots ? 2 : 1 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // A page that never draws often says why only here: a file that did not load
  // raises no page error.
  const seen = [];
  const collect = (kind, text) => seen.push(`${kind}: ${text}`);
  page.on("pageerror", (e) => collect("page error", e.stack || e.message));
  page.on("console", (m) => m.type() === "error" && collect("console", m.text()));
  page.on("requestfailed", (r) => collect("request failed", `${r.url()} (${r.failure()?.errorText ?? "no reason given"})`));
  page.on("response", (r) => r.status() >= 400 && collect("response", `${r.status()} ${r.url()}`));
  page.on("crash", () => collect("page crash", "the browser tab crashed"));
  try {
    await page.goto(`http://127.0.0.1:${port}/?live=1&theme=${theme}`);
    await page.waitForSelector("#root *");
  } catch (err) {
    console.error(`\nThe demo did not open at ${width} px: ${err.message.split("\n")[0]}`);
    console.error(seen.length ? seen.join("\n") : "The page reported no errors and no failed requests.");
    if (failures.length) console.error(`Failures before it:\n${failures.join("\n")}`);
    await browser.close();
    server.close();
    process.exit(1);
  }
  return { page, errors };
}

/** Moves the demo the way a tapped link does. */
const go = (page, href) =>
  page.evaluate((h) => {
    const a = document.createElement("a");
    a.href = h;
    document.body.append(a);
    a.click();
    a.remove();
  }, href);

async function check(label, page, errors, expectText) {
  await page.waitForTimeout(600);
  const text = (await page.locator("#root").innerText().catch(() => "")).trim();
  if (errors.length) failures.push(`${label}: ${errors.splice(0).join("; ")}`);
  else if (!text) failures.push(`${label}: rendered nothing`);
  else if (text.includes("This page is not in the demo.")) failures.push(`${label}: the demo has no such page (LIVE_PAGES in landing-static/demo/scenes.tsx lists them)`);
  else if (expectText && !text.includes(expectText)) failures.push(`${label}: no "${expectText}"`);
  else console.log(`ok  ${label}`);
}

if (shots) {
  mkdirSync(out, { recursive: true });
  for (const theme of themes) {
    for (const width of [390, 1440]) {
      const { page, errors } = await open(width, theme);
      // The hint that points at the roof button is the demo's own, not the app's.
      await page.evaluate(() => document.documentElement.classList.add("demo-roof-found"));
      for (const path of shots) {
        await go(page, path);
        await check(`${theme} ${width} ${path}`, page, errors);
        const file = join(out, `${path.slice(1).replaceAll("/", "-")}-${theme.replace(":", "-")}-${width}.png`);
        await page.waitForTimeout(900); // the page's arrival motion ends
        // Pages scroll inside the app's frame, so a tall window shows what is below the fold.
        const hidden = await page.evaluate(() =>
          Math.max(0, ...[document.scrollingElement, ...document.querySelectorAll("*")]
            .filter((el) => el === document.scrollingElement || /auto|scroll/.test(getComputedStyle(el).overflowY))
            .map((el) => el.scrollHeight - el.clientHeight)),
        );
        await page.setViewportSize({ width, height: Math.min(900 + hidden, 5000) });
        await page.waitForTimeout(400);
        await page.screenshot({ path: file });
        await page.setViewportSize({ width, height: 900 });
        console.log(`    ${file}`);
      }
      await page.close();
    }
  }
}

for (const width of shots ? [] : [390, 1440]) {
  const { page, errors } = await open(width);
  for (const path of PAGES) {
    await go(page, path);
    await check(`${width} ${path}`, page, errors);
  }

  // Scout: a suggestion chip, then Watch the price on a pick.
  const step = async (label, run, expectText) => {
    try {
      await run();
      await check(`${width} ${label}`, page, errors, expectText);
    } catch (err) {
      failures.push(`${width} ${label}: ${errors.splice(0).join("; ") || err.message.split("\n")[0]}`);
    }
  };
  await go(page, "/shopper/scout/scout-tv");
  await step("scout chip", () => page.getByRole("button", { name: "Any cheaper options?" }).click({ timeout: 5000 }), "This demo has no AI model");
  await go(page, "/shopper/scout/scout-tv");
  await step("scout watch", async () => {
    await page.getByText('Hisense 65" U7 Mini-LED').first().click({ timeout: 5000 });
    await page.getByRole("button", { name: "Watch the price" }).click({ timeout: 5000 });
  });

  // Adding: a write goes through the real core store and stays after a move.
  await go(page, "/home");
  await step("home add", async () => {
    const box = page.getByPlaceholder("Add to the list…");
    await box.fill("Smoke zucchini", { timeout: 5000 });
    await box.press("Enter");
  }, "Smoke zucchini");
  await go(page, "/groceries");
  await step("groceries add", async () => {
    const box = page.getByPlaceholder("Search or add, e.g. 2 milk");
    await box.fill("Smoke lemons", { timeout: 5000 });
    await box.press("Enter");
  }, "Smoke lemons");
  await go(page, "/calendar");
  await go(page, "/groceries");
  await step("groceries kept", async () => {}, "Smoke zucchini");

  // A row menu opens and closes (desktop rows show a More actions button).
  if (width >= 1024) {
    await step("row menu", async () => {
      await page.getByRole("button", { name: "More actions" }).first().click({ timeout: 5000 });
      await page.getByRole("menu").first().waitFor({ timeout: 5000 });
      await page.keyboard.press("Escape");
      await page.getByRole("menu").first().waitFor({ state: "hidden", timeout: 5000 });
    });
  }
  await page.close();
}

await browser.close();
server.close();
if (failures.length) {
  console.error(`\n${failures.length} demo smoke failure(s):\n${failures.join("\n")}`);
  process.exit(1);
}
console.log(shots ? "\nPictures taken." : "\nDemo smoke passed.");
