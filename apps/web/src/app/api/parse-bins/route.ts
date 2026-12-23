import { aiReadRoute } from "@/lib/ai/read-route";
import { parseBinCalendar } from "@/lib/ai/parser";
import { extractImagesFromPdf, extractPdfText, pdfBytes } from "@/lib/pdf-server";
import { refuse } from "@/lib/api-route";
import { personTimeZone, todayIn } from "@/lib/person-time-zone";

// Bin night: read a council bin calendar. Takes `images` (photos of the
// fridge magnet, as data URLs) or `pdf` (the council's PDF, base64). Answers
// the raw read; the setup sheet normalizes it with core's normalizeParsedBins
// and the person checks it before anything is saved.
export const maxDuration = 60;

export const POST = aiReadRoute("bins", { modules: ["bins"] }, async ({ userId, admin, read, json }) => {
  const { images, pdf } = await json();
  if (!(Array.isArray(images) && images.length) && !pdf) {
    return refuse(400, "A photo or PDF is required");
  }

  // "On or after today" is the person's own day.
  const today = todayIn(await personTimeZone(admin, userId));
  let raw: Record<string, unknown>;
  if (Array.isArray(images) && images.length) {
    raw = await read((key) => parseBinCalendar({ images: images.slice(0, 4) }, today, key));
  } else {
    const arrayBuffer = pdfBytes(pdf);
    // Council calendars are often drawn grids, so a page image reads better
    // than its text unless the text says plenty on its own.
    const text = await extractPdfText(arrayBuffer.slice(0)).catch(() => "");
    if (text.trim().length >= 400 && /\d{1,2}/.test(text)) {
      raw = await read((key) => parseBinCalendar({ text: text.slice(0, 30_000) }, today, key));
    } else {
      const pages = await extractImagesFromPdf(arrayBuffer);
      if (!pages.length) {
        return refuse(422, "Could not read the PDF.");
      }
      raw = await read((key) => parseBinCalendar({ images: pages.slice(0, 4) }, today, key));
    }
  }
  return raw;
});
