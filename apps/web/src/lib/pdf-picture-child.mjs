// Draws the first page of the PDF on stdin and writes it to stdout as WebP.
// Exit code 3 means the file has no page to draw (locked or broken).
//
// Runs in a process of its own (pdf-picture.ts), because pdf.js draws without
// a pause: a PDF made to be slow or huge would hold the whole server, and no
// timer in the same process could stop it.
import { createRequire } from "node:module";
import path from "node:path";
import { Worker } from "node:worker_threads";

const WIDTH = 1080;
/** A page longer than this many times its width is cut at the bottom. */
const MAX_RATIO = 2;
const QUALITY = 75;
/** A picture inside the page with more pixels than this is left out. A 600 dpi A4 scan has 35 million. */
const MAX_IMAGE_PIXELS = 40_000_000;
const NO_PICTURE = 3;

// If the server itself goes away, nobody is left to stop this process. A timer
// here would wait for the drawing, so it runs in a thread of its own.
new Worker('setTimeout(() => process.kill(process.pid, "SIGKILL"), 30_000)', { eval: true }).unref();

// What our own build must bring. A failure here is ours, not the file's.
const root = path.dirname(createRequire(import.meta.url).resolve("pdfjs-dist/package.json"));
createRequire(path.join(root, "package.json"))("@napi-rs/canvas");
const { getDocument, VerbosityLevel } = await import("pdfjs-dist/legacy/build/pdf.mjs");
globalThis.pdfjsWorker = await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
const folder = (name) => `${path.join(root, name)}/`;

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);

let picture;
try {
  const pdf = await getDocument({
    data: new Uint8Array(Buffer.concat(chunks)),
    // The server has no fonts of its own.
    standardFontDataUrl: folder("standard_fonts"),
    cMapUrl: folder("cmaps"),
    wasmUrl: folder("wasm"),
    iccUrl: folder("iccs"),
    maxImageSize: MAX_IMAGE_PIXELS,
    verbosity: VerbosityLevel.ERRORS,
  }).promise;
  const page = await pdf.getPage(1);
  const viewport = page.getViewport({ scale: WIDTH / page.getViewport({ scale: 1 }).width });
  const height = Math.max(1, Math.round(Math.min(viewport.height, WIDTH * MAX_RATIO)));
  const { canvas, context } = pdf.canvasFactory.create(WIDTH, height);
  await page.render({ canvas, canvasContext: context, viewport }).promise;
  picture = await canvas.encode("webp", QUALITY);
} catch (e) {
  // The parent reads this: a script of its own has no error gateway.
  process.stderr.write(`${e?.stack ?? e}\n`, () => process.exit(NO_PICTURE));
}
if (picture) process.stdout.write(picture, () => process.exit(0));
