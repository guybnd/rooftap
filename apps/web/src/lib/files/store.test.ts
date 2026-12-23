import { describe, expect, it } from "vitest";
import { s3ConfigFromEnv } from "@/lib/r2-sign.mjs";
import { s3Store, supabaseStore } from "./store";

// The S3-compatible adapter: one store for R2 today and AWS S3, Backblaze B2
// or MinIO later, picked by settings alone (HOUP-848).

const R2 = { R2_ACCOUNT_ID: "acct", R2_ACCESS_KEY_ID: "a", R2_SECRET_ACCESS_KEY: "s", R2_BUCKET: "homeup" };

describe("s3ConfigFromEnv", () => {
  it("reads the older R2 settings", () => {
    expect(s3ConfigFromEnv(R2)).toEqual({ host: "acct.r2.cloudflarestorage.com", region: "auto", bucket: "homeup", accessKeyId: "a", secretAccessKey: "s" });
  });

  it("prefers FILE_STORE_* for any S3 provider", () => {
    const env = { ...R2, FILE_STORE_ENDPOINT: "https://s3.eu-west-1.amazonaws.com/", FILE_STORE_REGION: "eu-west-1", FILE_STORE_BUCKET: "rooftap", FILE_STORE_ACCESS_KEY_ID: "k", FILE_STORE_SECRET_ACCESS_KEY: "x" };
    expect(s3ConfigFromEnv(env)).toEqual({ host: "s3.eu-west-1.amazonaws.com", region: "eu-west-1", bucket: "rooftap", accessKeyId: "k", secretAccessKey: "x" });
  });

  it("is off when FILE_STORE_* is half set, rather than falling back to R2", () => {
    expect(s3ConfigFromEnv({ ...R2, FILE_STORE_BUCKET: "rooftap" })).toBeNull();
    expect(s3ConfigFromEnv({})).toBeNull();
  });
});

const CONFIG = { host: "s3.example.com", region: "us-east-1", bucket: "b", accessKeyId: "k", secretAccessKey: "x" };

function fakeFetch(answer: (url: URL, init?: RequestInit) => Response) {
  const calls: { url: URL; method: string }[] = [];
  const fn = (async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    calls.push({ url, method: init?.method ?? "GET" });
    return answer(url, init);
  }) as unknown as typeof fetch;
  return { fn, calls };
}

describe("s3Store", () => {
  it("signs path-style URLs for the bucket and key, and pins an upload's type and size", async () => {
    const store = s3Store(CONFIG);
    const { url } = await store.uploadUrl("documents/g/i/a b.pdf", "application/pdf", 42, 900);
    const u = new URL(url);
    expect(u.host).toBe("s3.example.com");
    expect(u.pathname).toBe("/b/documents/g/i/a%20b.pdf");
    expect(u.searchParams.get("X-Amz-SignedHeaders")).toBe("content-length;content-type;host");
    expect(u.searchParams.get("X-Amz-Expires")).toBe("900");
  });

  it("reads a 404 as missing and any other failure as an outage", async () => {
    expect(await s3Store(CONFIG, fakeFetch(() => new Response(null, { status: 404 })).fn).exists("k/x")).toBe(false);
    expect(await s3Store(CONFIG, fakeFetch(() => new Response(null, { status: 200 })).fn).exists("k/x")).toBe(true);
    await expect(s3Store(CONFIG, fakeFetch(() => new Response(null, { status: 503 })).fn).exists("k/x")).rejects.toThrow();
    await expect(s3Store(CONFIG, fakeFetch(() => new Response(null, { status: 403 })).fn).exists("k/x")).rejects.toThrow(/list the bucket/);
  });

  // HOUP-1051: R2 allowed only localhost, so browsers on the real site were blocked.
  it("asks the store's CORS rules whether a browser on an origin may PUT", async () => {
    const cors = (allow: string | null, status = 204) => fakeFetch((_u, init) => {
      expect(init?.method).toBe("OPTIONS");
      expect((init?.headers as Record<string, string>)["Access-Control-Request-Method"]).toBe("PUT");
      return new Response(null, { status, headers: allow ? { "access-control-allow-origin": allow } : {} });
    }).fn;
    expect(await s3Store(CONFIG, cors("https://app.example")).allowsBrowserUploads!("https://app.example")).toBe(true);
    expect(await s3Store(CONFIG, cors("*")).allowsBrowserUploads!("https://app.example")).toBe(true);
    expect(await s3Store(CONFIG, cors(null, 403)).allowsBrowserUploads!("https://app.example")).toBe(false);
    expect(await s3Store(CONFIG, cors("http://localhost:3000")).allowsBrowserUploads!("https://app.example")).toBe(false);
    // No answer is not a refusal: an outage, a rate limit or a proxy throws.
    await expect(s3Store(CONFIG, cors(null, 503)).allowsBrowserUploads!("https://app.example")).rejects.toThrow();
    await expect(s3Store(CONFIG, cors(null, 429)).allowsBrowserUploads!("https://app.example")).rejects.toThrow();
    const { fn, calls } = fakeFetch(() => new Response(null, { status: 204, headers: { "access-control-allow-origin": "https://app.example" } }));
    await s3Store(CONFIG, fn).allowsBrowserUploads!("https://app.example");
    expect(`${calls[0].url.host}${calls[0].url.pathname}`).toBe("s3.example.com/b/cors-check");
  });

  it("lists every page under a prefix", async () => {
    const pages = [
      `<ListBucketResult><Contents><Key>documents/g/a&amp;b.pdf</Key><Size>10</Size></Contents><IsTruncated>true</IsTruncated><NextContinuationToken>t1</NextContinuationToken></ListBucketResult>`,
      `<ListBucketResult><Contents><Key>documents/g/c.pdf</Key><Size>5</Size></Contents><IsTruncated>false</IsTruncated></ListBucketResult>`,
    ];
    const { fn, calls } = fakeFetch(() => new Response(pages.shift()));
    const list = await s3Store(CONFIG, fn).list("documents/g/");
    expect(list).toEqual([
      { key: "documents/g/a&b.pdf", size: 10 },
      { key: "documents/g/c.pdf", size: 5 },
    ]);
    expect(calls[0].url.pathname).toBe("/b");
    expect(calls[0].url.searchParams.get("prefix")).toBe("documents/g/");
    expect(calls[1].url.searchParams.get("continuation-token")).toBe("t1");
  });
});

describe("supabaseStore", () => {
  const linkFor = (token: string) =>
    supabaseStore({ storage: { from: () => ({ createSignedUploadUrl: async () => ({ data: { signedUrl: "https://s.test/x", token }, error: null }) }) } } as never).uploadUrl("documents/g/i/a.pdf", "application/pdf", 42, 900);

  it("reads how long an upload link lasts from the link's own token", async () => {
    // The storage server picks the life: a self-hosted one may use 60 seconds.
    const token = (exp: unknown) => `h.${Buffer.from(JSON.stringify({ exp })).toString("base64url")}.s`;
    const seconds = (await linkFor(token(Math.floor(Date.now() / 1000) + 60))).lastsSeconds!;
    expect(seconds).toBeGreaterThan(57);
    expect(seconds).toBeLessThanOrEqual(60);
    expect((await linkFor(token("soon"))).lastsSeconds).toBeUndefined();
    expect((await linkFor("not a token")).lastsSeconds).toBeUndefined();
  });
});
