// The routed region is its own stacking context, so anything a page fixes to
// the screen in place sits under the top bar, the phone tab bar and the
// capture button: its own Cancel, Close or Stop shows and cannot be tapped. A
// layer over the whole app is drawn on the body: `FullScreenLayer`, or a sheet
// or dialog, which bring their own portal. A bar that floats over a page is
// `FloatingBar`, which stays clear of the tab bar.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.join(__dirname, "..");
const files = (fs.readdirSync(SRC, { recursive: true }) as string[])
  .filter((file) => file.endsWith(".tsx") && !/\.test\./.test(file))
  .map((file) => ({ file, code: fs.readFileSync(path.join(SRC, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "") }));

/** Layers with nothing of their own to tap, or drawn beside the routed region and not in it. This list only shrinks. */
const IN_PLACE = [
  "app/groceries/shelf-life/page.tsx", // catches the tap that closes a small menu
  "components/app-sidebar.tsx", // the shell itself
  "components/cook/cook-heads.tsx", // mounted by the shell
  "components/ui/spectrum-sweep.tsx", // a wash of colour, takes no taps
];

describe("layers over the whole app", () => {
  it("are drawn on the body", () => {
    const inPlace = files.filter(({ code }) => /\bfixed inset-0\b/.test(code) && !/createPortal\(|Primitive\.Portal|<(?:Dialog|Sheet)Portal/.test(code)).map(({ file }) => file);
    expect(inPlace.sort(), "use FullScreenLayer (components/ui/full-screen-layer.tsx)").toEqual(IN_PLACE);
  });

  it("a page never fixes a bar to the foot of the screen itself", () => {
    const own = files.filter(({ file, code }) => file.startsWith("app/") && /["'`\s]fixed\s[^"'`]*\bbottom-/.test(code)).map(({ file }) => file);
    expect(own, "use FloatingBar (components/ui/floating-bar.tsx)").toEqual([]);
  });

  it("the floating bar stands clear of the phone tab bar", () => {
    const bar = files.find(({ file }) => file === "components/ui/floating-bar.tsx")!.code;
    expect(bar).toContain("bottom-[calc(5.5rem+env(safe-area-inset-bottom))]");
  });
});
