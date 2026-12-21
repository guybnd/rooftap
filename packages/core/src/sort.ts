// Null-safe string comparator for Array.sort. Store rows can transiently carry
// undefined string fields (partial hydration / tombstoned Legend-State rows,
// see HOUP-299/HOUP-300) — a raw `a.x.localeCompare(b.x)` inside a render-time
// sort crashes the whole page, so every comparator over data-derived strings
// must go through this guard. Missing values sort first, before any non-empty string.
export function compareStrings(a?: string | null, b?: string | null): number {
  return (a ?? '').localeCompare(b ?? '');
}

// Comparator for ISO calendar days (YYYY-MM-DD) and clock times (HH:MM or
// HH:MM:SS): plain code-unit order, which for these shapes is the same order
// localeCompare gives (sort.test.ts checks both over mixed values) without the
// ICU collation cost on every compare. Missing values sort first, as in
// compareStrings. Not for full timestamps: '...00+00:00' and '...00.123Z' at
// the same second order differently under the two.
export function compareIso(a?: string | null, b?: string | null): number {
  const x = a ?? '';
  const y = b ?? '';
  return x < y ? -1 : x > y ? 1 : 0;
}

// Oldest-first comparator for row timestamps. A row saved on this device carries
// a null created_at until the server stamps it (create-group-store rule 5), so a
// sort on created_at must not call localeCompare on it. An unstamped row is the
// newest one, so it sorts after every stamped row. Flip the arguments for newest-first.
export function compareCreatedAt(a?: string | null, b?: string | null): number {
  if (!a || !b) return (a ? 0 : 1) - (b ? 0 : 1);
  return a.localeCompare(b);
}
