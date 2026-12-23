import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// A hostile name server: each name answers with its list, one entry per question.
const answers = new Map<string, string[]>();
vi.mock("node:dns/promises", () => ({
  lookup: vi.fn(async (host: string) => {
    const left = answers.get(host) ?? [];
    const address = left.length > 1 ? left.shift()! : left[0];
    if (!address) throw new Error("ENOTFOUND");
    return address.split("+").map((a) => ({ address: a, family: a.includes(":") ? 6 : 4 }));
  }),
}));
// Lets one test treat this machine's own test server as if it were public.
let loopbackIsPublic = false;
vi.mock("@homeup/core", async (original) => {
  const core = await original<typeof import("@homeup/core")>();
  return { ...core, isPrivateAddress: (a: string) => !(loopbackIsPublic && a === "127.0.0.1") && core.isPrivateAddress(a) };
});

import { fetchPublic, publicDial, readCapped, readWhole } from "./public-fetch";

let server: Server;
let port = 0;
let hits: string[] = [];

beforeAll(async () => {
  server = createServer((req, res) => {
    hits.push(`${req.headers["x-test"] ?? ""} ${req.url}`);
    if (req.url === "/hop") res.writeHead(302, { location: "/next" }).end();
    else res.end("the inside page");
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  port = (server.address() as AddressInfo).port;
});
afterAll(() => new Promise((done) => server.close(done)));
beforeEach(() => {
  answers.clear();
  hits = [];
  loopbackIsPublic = false;
});

describe("publicDial", () => {
  it("connects to the address it checked and passes the headers on", async () => {
    loopbackIsPublic = true;
    answers.set("shop.example", ["127.0.0.1"]);
    const res = await publicDial(`http://shop.example:${port}/page`, { headers: new Headers({ "x-test": "yes" }) });
    expect(await res.text()).toBe("the inside page");
    expect(hits).toEqual(["yes /page"]);
  });

  it("leaves a redirect to the caller", async () => {
    loopbackIsPublic = true;
    answers.set("shop.example", ["127.0.0.1"]);
    expect((await publicDial(`http://shop.example:${port}/hop`)).status).toBe(302);
    expect(hits).toEqual([" /hop"]);
  });

  // The gap this file closes: a check before the fetch saw the first answer, the fetch used the second.
  it("refuses a name that turns private after an earlier check passed", async () => {
    answers.set("rebind.example", ["93.184.216.34", "127.0.0.1"]);
    const { lookup } = await import("node:dns/promises");
    expect(await lookup("rebind.example", { all: true })).toEqual([{ address: "93.184.216.34", family: 4 }]);
    await expect(publicDial(`http://rebind.example:${port}/secret`)).rejects.toThrow("can't be opened");
    expect(hits).toEqual([]);
  });

  it("refuses a name with one private address among public ones", async () => {
    answers.set("mixed.example", ["93.184.216.34+127.0.0.1"]);
    await expect(publicDial(`http://mixed.example:${port}/`)).rejects.toThrow("can't be opened");
  });

  it("refuses private addresses written in the link, in any form", async () => {
    for (const host of ["127.0.0.1", "2130706433", "0x7f.1", "[::1]", "[::ffff:127.0.0.1]", "[64:ff9b::7f00:1]", "169.254.169.254"]) {
      await expect(publicDial(`http://${host}:${port}/`), host).rejects.toThrow("can't be opened");
    }
    expect(hits).toEqual([]);
  });
});

describe("fetchPublic", () => {
  const options = { headers: {}, timeoutMs: 1000 };

  it("refuses non-web links and private hosts before dialling", async () => {
    const dial = vi.fn();
    for (const raw of ["file:///etc/passwd", "http://127.0.0.1/admin", "http://[::1]/", "http://[::ffff:7f00:1]/", "http://nas.local/", "not a link"]) {
      await expect(fetchPublic(raw, { ...options, dial }), raw).rejects.toThrow("can't be opened");
    }
    expect(dial).not.toHaveBeenCalled();
  });

  it("checks every hop of a redirect", async () => {
    const dial = vi.fn(async () => new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest/meta-data" } }));
    await expect(fetchPublic("https://shop.example/", { ...options, dial })).rejects.toThrow("can't be opened");
    expect(dial).toHaveBeenCalledTimes(1);
  });

  it("gives up on a loop", async () => {
    const dial = vi.fn(async () => new Response(null, { status: 302, headers: { location: "/again" } }));
    await expect(fetchPublic("https://shop.example/", { ...options, dial })).rejects.toThrow("too many times");
    expect(dial).toHaveBeenCalledTimes(5);
  });
});

describe("readWhole", () => {
  it("gives all of it, or nothing when it is too big, also with no length named", async () => {
    expect(new TextDecoder().decode((await readWhole(new Response("abc"), 3))!)).toBe("abc");
    const chunked = () => new Response(new ReadableStream({ start: (c) => { c.enqueue(new Uint8Array(3)); c.enqueue(new Uint8Array(3)); c.close(); } }));
    expect(await readWhole(chunked(), 5)).toBeNull();
    expect((await readWhole(chunked(), 6))!.byteLength).toBe(6);
  });
});

describe("readCapped", () => {
  it("stops at the limit", async () => {
    expect(await readCapped(new Response("abcdefgh"), 3)).toBe("abc");
    expect(await readCapped(new Response("ab"), 3)).toBe("ab");
  });
});
