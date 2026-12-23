import { aiReadRoute } from "@/lib/ai/read-route";
import { parseRecipeFromImages } from "@/lib/ai/parser";
import { extractImagesFromPdf, pdfBytes } from "@/lib/pdf-server";
import { refuse } from "@/lib/api-route";

// FLUX-202: parse a recipe photo (cookbook page, handwritten card, screenshot)
// into structured fields to prefill the recipe form. Accepts image data URLs
// directly, or a base64 PDF which is rendered to images server-side (reusing
// the listing-parser pipeline).
export const maxDuration = 60;

export const POST = aiReadRoute("recipe", { modules: ["recipes"] }, async ({ read, json }) => {
  const { images, pdf, libraryNames } = await json<{ images?: string[]; pdf?: unknown; libraryNames?: unknown }>();
  if (!images?.length && !pdf) {
    return refuse(400, "An image or PDF is required");
  }

  let dataUrls: string[] = Array.isArray(images) ? images : [];

  if (!dataUrls.length && pdf) {
    dataUrls = await extractImagesFromPdf(pdfBytes(pdf));
    if (!dataUrls.length) {
      return refuse(422, "Could not read the PDF.");
    }
  }

  // FLUX-205: item-library names (grocery items + prior recipe ingredients),
  // passed through to the Gemini prompt so "item" can snap to our conventions.
  return read((key) => parseRecipeFromImages(dataUrls, Array.isArray(libraryNames) ? libraryNames : [], key));
});
