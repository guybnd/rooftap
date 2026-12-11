import { describe, expect, it } from "vitest";
import { extractPdfTextPages } from "./pdf-server";

/** A small real PDF with one line of text on each page. */
function makePdf(lines: string[]): ArrayBuffer {
  const objects: string[] = [];
  const kids = lines.map((_, i) => `${3 + i * 2} 0 R`).join(" ");
  objects.push("<< /Type /Catalog /Pages 2 0 R >>");
  objects.push(`<< /Type /Pages /Kids [${kids}] /Count ${lines.length} >>`);
  const font = 3 + lines.length * 2;
  lines.forEach((line, i) => {
    const stream = `BT /F1 12 Tf 72 720 Td (${line}) Tj ET`;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${4 + i * 2} 0 R /Resources << /Font << /F1 ${font} 0 R >> >> >>`);
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out).buffer as ArrayBuffer;
}

describe("extractPdfTextPages", () => {
  it("reads each page's text and says how many pages there are", async () => {
    const pdf = makePdf(["Policy number 4471", "Excess 500", "Renews 1 March"]);
    const all = await extractPdfTextPages(pdf, 40);
    expect(all).toMatchObject({ pagesRead: 3, totalPages: 3 });
    expect(all.text).toContain("Policy number 4471");
    expect(all.text).toContain("Renews 1 March");
    const cut = await extractPdfTextPages(pdf, 2);
    expect(cut).toMatchObject({ pagesRead: 2, totalPages: 3 });
    expect(cut.text).not.toContain("Renews");
  });
});
