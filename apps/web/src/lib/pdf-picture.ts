import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { envRecord } from "@/lib/env";

// A picture of a PDF's first page, drawn on our own server with no outside
// service. The drawing runs in a process of its own (pdf-picture-child.mjs)
// that is stopped when it takes too long or too much memory, so one bad file
// can't hold the server. One file is drawn at a time, for the same reason.
// next.config.ts ships the child and what it loads with the preview route.

const CHILD = "src/lib/pdf-picture-child.mjs";
/** The child's exit code for a file with no page to draw. */
const NO_PICTURE = 3;
const MAX_MS = 15_000;
const MAX_MEMORY_BYTES = 800 * 1024 * 1024;
const CHECK_MEMORY_MS = 50;
/** JavaScript's own share of that memory, the same on every machine. */
const HEAP_MB = 600;
/** How long the file itself may take to arrive. Everyone else waits behind it. */
const LOAD_MS = 12_000;

/** The child's file: the server runs from the web app's folder, or from the repo's root. */
function childFile(): string {
  const found = [CHILD, `apps/web/${CHILD}`].map((file) => path.join(/* turbopackIgnore: true */ process.cwd(), file)).find((file) => existsSync(file));
  if (!found) throw new Error("the PDF drawing script is missing from this build (next.config.ts outputFileTracingIncludes)");
  return found;
}

/** The memory a process holds, or 0 where the system does not say (only Linux does here). */
function memoryOf(pid: number): number {
  try {
    return Number(/VmRSS:\s+(\d+) kB/.exec(readFileSync(`/proc/${pid}/status`, "utf8"))?.[1] ?? 0) * 1024;
  } catch {
    return 0;
  }
}

function drawInChild(pdf: ArrayBuffer, maxMs: number): Promise<Uint8Array | null> {
  return new Promise((resolve, reject) => {
    // No server settings or keys: the child reads a file a person sent.
    // LD_LIBRARY_PATH is where some hosts keep the libraries Node itself needs.
    const libraries = envRecord().LD_LIBRARY_PATH;
    const env = { NODE_ENV: "production", ...(libraries && { LD_LIBRARY_PATH: libraries }) } as NodeJS.ProcessEnv;
    const child = spawn(process.execPath, [`--max-old-space-size=${HEAP_MB}`, childFile()], { env, stdio: ["pipe", "pipe", "pipe"] });
    const started = Date.now();
    const out: Buffer[] = [];
    let said = "";
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const watch = () => {
      if (Date.now() - started > maxMs || memoryOf(child.pid ?? 0) > MAX_MEMORY_BYTES) {
        stopped = true;
        child.kill("SIGKILL");
        return;
      }
      timer = setTimeout(watch, CHECK_MEMORY_MS);
    };
    timer = setTimeout(watch, CHECK_MEMORY_MS);
    child.stdout.on("data", (chunk: Buffer) => out.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => (said = (said + chunk).slice(-2000)));
    // A child that stops early closes its input: its exit says why.
    child.stdin.on("error", () => {});
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      // Ended by a signal (or 128 and up): the file crashed it or ran it out of memory.
      if (stopped || signal || code === NO_PICTURE || (code ?? 0) >= 128) resolve(null);
      else if (code === 0 && out.length) resolve(new Uint8Array(Buffer.concat(out)));
      else reject(new Error(`the PDF drawing script failed (${code}): ${said}`));
    });
    child.stdin.end(Buffer.from(pdf));
  });
}

/** What `load` answers, or an error once it takes too long. */
async function inTime<T>(load: () => Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("the file took too long to arrive")), LOAD_MS);
  });
  try {
    return await Promise.race([load(), late]);
  } finally {
    clearTimeout(timer);
  }
}

let line: Promise<unknown> = Promise.resolve();

/**
 * The first page as a WebP, or null when the file can't be drawn (locked,
 * broken, too slow or too big). `load` is asked for the file when its turn
 * comes, so waiting files are not held in memory; undefined when it has none.
 */
export function drawPdfFirstPage(load: () => Promise<ArrayBuffer | null>, maxMs = MAX_MS): Promise<Uint8Array | null | undefined> {
  const turn = line.then(async () => {
    const pdf = await inTime(load);
    return pdf ? drawInChild(pdf, maxMs) : undefined;
  });
  line = turn.catch(() => {
    // The caller of this turn hears of it: the next turn only waits for its end.
  });
  return turn;
}
