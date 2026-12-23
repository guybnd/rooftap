import { aiReadRoute } from "@/lib/ai/read-route";
import { resolveServerKey } from "@/lib/admin-config";
import { scraperRequest } from "@/lib/gateways/web-search";
import { parseListingFromHtml, parseListingFromImages } from "@/lib/ai/parser";
import { extractPdfText, extractImagesFromPdf } from "@/lib/pdf-server";
import { serverFiles } from "@/lib/files/server-files";
import { fetchPublic, readCapped, readWhole } from "@/lib/public-fetch";
import { APARTMENT_PHOTO_URL_TTL_SECONDS } from "@homeup/core";
import { errorText, refuse } from "@/lib/api-route";

export const maxDuration = 60;

const LISTING_BYTES_MAX = 8_000_000;
const PDF_BYTES_MAX = 40_000_000;
const REA_LISTING_RE = /^https?:\/\/(www\.)?realestate\.com\.au\/property-[^?#]+/;

function toReaPdfUrl(url: string): string | null {
  const match = url.match(REA_LISTING_RE);
  if (!match) return null;
  const base = url.split("?")[0].split("#")[0];
  return base.endsWith(".pdf") ? base : `${base}.pdf`;
}

async function fetchPdf(pdfUrl: string): Promise<ArrayBuffer> {
  const { res } = await fetchPublic(pdfUrl, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36",
      Accept: "application/pdf,*/*",
    },
    timeoutMs: 30_000,
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch PDF (HTTP ${res.status})`);
  }
  const pdf = await readWhole(res, PDF_BYTES_MAX);
  if (!pdf) throw new Error("The PDF is too big");
  return pdf.buffer;
}

async function fetchListingHtml(url: string): Promise<string> {
  const scraperApiKey = await resolveServerKey("SCRAPER_API_KEY");

  if (scraperApiKey) {
    const hostname = new URL(url).hostname;
    const res = await scraperRequest(scraperApiKey, url, { timeoutMs: 60_000 });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      if (body.includes("upgrade your plan")) {
        throw new Error(
          `ScraperAPI requires a paid plan for ${hostname}. Try a domain.com.au link instead, or upgrade your ScraperAPI plan.`
        );
      }
      throw new Error(`ScraperAPI returned HTTP ${res.status} for ${hostname}`);
    }
    return res.text();
  }

  const { res } = await fetchPublic(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
      "Accept-Language": "en-AU,en;q=0.9",
      "Sec-Fetch-Dest": "document",
      "Sec-Fetch-Mode": "navigate",
      "Sec-Fetch-Site": "none",
      "Upgrade-Insecure-Requests": "1",
    },
    timeoutMs: 15_000,
  });

  if (!res.ok) {
    throw new Error(`Listing site returned HTTP ${res.status}. Try a domain.com.au link, or add SCRAPER_API_KEY.`);
  }
  return readCapped(res, LISTING_BYTES_MAX);
}

function listingFailed(e: unknown): Response {
  const message = errorText(e, "Unknown error");
  const status = (e as { status?: number })?.status;
  if (message.includes("OPENAI_API_KEY")) return refuse(500, message);
  return refuse(status === 429 ? 429 : 500, `Parse failed: ${message}`, { openaiStatus: status });
}

export const POST = aiReadRoute("listing", { modules: ["search"], onError: listingFailed }, async ({ userId, admin, read, json }) => {
  const { url, html: providedHtml, text, images } = await json<{ url?: string; html?: string; text?: string; images?: string[] }>();

  if (!url && !text && !images?.length) {
    return refuse(400, "URL, text, or images required");
  }

  if (url) {
    try {
      new URL(url);
    } catch {
      return refuse(400, "Invalid URL");
    }
  }

  if (images?.length) {
    return read((key) => parseListingFromImages(images, url, key));
  }

  // realestate.com.au: try PDF extraction, fall back to HTML scraping
  if (url) {
    const pdfUrl = toReaPdfUrl(url);
    if (pdfUrl) {
      try {
        const buffer = await fetchPdf(pdfUrl);
        const pdfImages = await extractImagesFromPdf(buffer);
        const pdfText = await extractPdfText(buffer);
        const parsed = await read((key) => parseListingFromHtml(pdfText, url, key));
        if (pdfImages.length > 0) {
          // Kept in the household's folder; the apps open them through the
          // file gate, which checks the home each saved photo belongs to.
          const { data: membership } = await admin
            .from("group_members")
            .select("group_id")
            .eq("user_id", userId)
            .limit(1)
            .maybeSingle();
          const folder = membership?.group_id ? `pdf-extracts/${membership.group_id}` : `${userId}/pdf-extracts`;
          const files = serverFiles(admin);
          const uploadedUrls: string[] = [];
          for (const dataUrl of pdfImages) {
            const base64 = dataUrl.split(",")[1];
            const buf = Buffer.from(base64, "base64");
            const path = `${folder}/${crypto.randomUUID()}.jpg`;
            try {
              await files.put("apartment-photos", path, buf, "image/jpeg");
              // A short-lived link for the preview. Saved rows map it back
              // to the path (core apartmentPhotoPath) and get fresh links.
              const url = (await files.viewUrls("apartment-photos", [path], APARTMENT_PHOTO_URL_TTL_SECONDS)).get(path);
              if (url) uploadedUrls.push(url);
            } catch {
              // One picture that can't be stored is left out.
            }
          }
          if (uploadedUrls.length > 0) {
            parsed.image_urls = uploadedUrls;
          }
        }
        return parsed;
      } catch {
        // PDF fetch failed (blocked IP, etc.) — fall through to HTML scraping
      }
    }
  }

  // With no text there is a link: the check above answered 400 otherwise.
  const content = text || providedHtml || (await fetchListingHtml(url!));

  return read((key) => parseListingFromHtml(content, url || "pasted text", key));
});
