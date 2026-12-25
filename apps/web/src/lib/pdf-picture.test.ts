import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { drawPdfFirstPage } from "./pdf-picture";

/** A one-page PDF of this size with a line of Helvetica, a font the file does not carry. */
function onePage(width: number, height: number, stream =  `BT /F1 40 Tf 40 ${height - 80} Td (Policy 4471) Tj ET`): ArrayBuffer {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>`,
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const at = objects.map((body, i) => {
    const offset = out.length;
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return offset;
  });
  const xref = out.length;
  out += `xref\n0 6\n0000000000 65535 f \n${at.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out).buffer as ArrayBuffer;
}

/** The picture's size, and how many of its pixels are dark. */
async function look(webp: Uint8Array) {
  const { data, info } = await sharp(webp).greyscale().raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, dark: data.filter((v) => v < 100).length };
}

const draw = (pdf: ArrayBuffer) => drawPdfFirstPage(async () => pdf);

describe("drawPdfFirstPage", () => {
  it("draws the page with its text, on a server with no fonts of its own", async () => {
    const page = await look((await draw(onePage(595, 842)))!);
    expect(page.width).toBe(1080);
    expect(page.height).toBe(1528);
    expect(page.dark).toBeGreaterThan(2000);
  });

  it("cuts a very long page", async () => {
    expect(await look((await draw(onePage(300, 9000)))!)).toMatchObject({ width: 1080, height: 2160 });
  });

  it("answers null for a file that is not a readable PDF", async () => {
    expect(await draw(new TextEncoder().encode("not a pdf").buffer as ArrayBuffer)).toBeNull();
  });

  it("answers undefined when there is no file to draw, and goes on after a failed read", async () => {
    expect(await drawPdfFirstPage(async () => null)).toBeUndefined();
    await expect(drawPdfFirstPage(async () => Promise.reject(new Error("store down")))).rejects.toThrow("store down");
    expect(await draw(onePage(595, 842))).toBeTruthy();
  });

  // pdf.js draws without a pause, so a timer in the same process never fired:
  // a file of a few KB held the whole server for minutes.
  it("stops a file made to be slow, and the server goes on meanwhile", async () => {
    let beats = 0;
    const heart = setInterval(() => beats++, 100);
    const slow = onePage(595, 842, "0 0 595 842 re B ".repeat(60_000));
    const started = Date.now();
    const [first, next] = await Promise.all([drawPdfFirstPage(async () => slow, 2000), draw(onePage(595, 842))]);
    clearInterval(heart);
    expect(first).toBeNull();
    expect(next).toBeTruthy();
    expect(Date.now() - started).toBeLessThan(15_000);
    expect(beats).toBeGreaterThan(10);
  });
});
