// Shared check for the "shrink-only baseline" guard tests.
//
// A guard counts something per file (or per key) and compares it with a
// baseline of what was left when the rule arrived. The check fails only when a
// count goes ABOVE its baseline, or a key with no baseline entry appears. A
// count that drops below its baseline passes and prints a warning to lower the
// entry. Failing on a drop turned main red when two green PRs merged in
// sequence: one fixed a file, the other still carried the old number.
//
// Every guard imports this one file by relative path (plain ESM, so all four
// vitest workspaces and node:test can load it; types in guard-baseline.d.mts).

/**
 * Turn a Map, a plain object or a list of keys into a Map of counts. Keys are
 * often file paths, and baselines write them with "/", so a Windows path
 * counts as the same key.
 */
export function toCounts(input) {
  const out = new Map();
  if (input == null) return out;
  const add = (key, value) => {
    const n = typeof value === "number" ? value : value ? 1 : 0;
    const name = String(key).replaceAll("\\", "/");
    if (n > 0) out.set(name, (out.get(name) ?? 0) + n);
  };
  if (input instanceof Map) {
    for (const [key, value] of input) add(key, value);
  } else if (Array.isArray(input) || input instanceof Set) {
    for (const key of input) add(key, 1);
  } else {
    for (const [key, value] of Object.entries(input)) add(key, value);
  }
  return out;
}

/** Compare counts with a baseline. Pure: no throw, no warning. */
export function compareBaseline(counts, baseline) {
  const found = toCounts(counts);
  const allowed = toCounts(baseline);
  const over = [];
  const stale = [];
  for (const [key, n] of found) {
    const limit = allowed.get(key) ?? 0;
    if (n > limit) over.push({ key, count: n, baseline: limit });
  }
  for (const [key, limit] of allowed) {
    const n = found.get(key) ?? 0;
    if (n < limit) stale.push({ key, count: n, baseline: limit });
  }
  const byKey = (a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  return { over: over.sort(byKey), stale: stale.sort(byKey) };
}

function describeOver({ key, count, baseline }) {
  return baseline === 0 ? `${key}: ${count} (not in the baseline)` : `${key}: ${count} (baseline ${baseline})`;
}

function describeStale({ key, count }) {
  return count === 0 ? `delete the entry for ${key}` : `lower the entry for ${key} to ${count}`;
}

/**
 * Fail (throw) when a count is above its baseline; warn when one is below.
 *
 * @param {object} options
 * @param {string} options.name the baseline's name, for the messages
 * @param {Map|object|Iterable} options.counts what the code has now, per key
 * @param {Map|object|Iterable} options.baseline what is allowed, per key
 * @param {string | ((over: Array) => string)} [options.fix] how to fix an
 *   entry that went over, or a function of the over entries that says so
 * @param {(message: string) => void} [options.warn] defaults to console.warn
 * @returns {{ over: Array, stale: Array }}
 */
export function checkBaseline({ name, counts, baseline, fix, warn = (m) => console.warn(m) }) {
  const result = compareBaseline(counts, baseline);
  if (result.stale.length > 0) {
    warn(
      `${name} can shrink (a warning only, so merge order cannot break main):\n` +
        result.stale.map((s) => `  - ${describeStale(s)}`).join("\n"),
    );
  }
  if (result.over.length > 0) {
    throw new Error(
      `${name}: over the baseline\n` +
        result.over.map((o) => `  - ${describeOver(o)}`).join("\n") +
        (fix ? `\n${typeof fix === "function" ? fix(result.over) : fix}` : ""),
    );
  }
  return result;
}
