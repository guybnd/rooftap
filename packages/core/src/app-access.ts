// What one connected app may do (HOUP-1102). Every app a person connects over
// MCP, and their bot API key, carries one of these levels. The person's own
// MCP settings (on/off, read-only, allowed tools) stay the upper limit: an app
// never gets a tool that either one leaves out. The server enforces the level
// on every call (apps/web/src/lib/mcp-settings.ts); both apps show these words.

export type AppAccess = 'read' | 'files' | 'full';

/** From the least to the most. */
export const APP_ACCESS_LEVELS: ReadonlyArray<{ value: AppAccess; label: string; description: string }> = [
  { value: 'read', label: 'Read only', description: 'Sees your lists, plans, costs and files. Changes nothing.' },
  { value: 'files', label: 'Read and add files', description: 'Also adds files to Documents. Changes nothing else.' },
  { value: 'full', label: 'Full access', description: 'Also adds, changes and deletes, like you can.' },
];

/** A level someone sent, or null when it isn't one. */
export function parseAppAccess(value: unknown): AppAccess | null {
  return APP_ACCESS_LEVELS.find((l) => l.value === value)?.value ?? null;
}

/**
 * The level a stored connection has. A row with no such column (a database
 * from before the levels) keeps the full access it always had; a value this
 * server doesn't know gets the least.
 */
export function storedAppAccess(row: { access?: unknown }): AppAccess {
  if (row.access === undefined) return 'full';
  return parseAppAccess(row.access) ?? 'read';
}

/** The level that allows the least of these, or null when there are none. */
export function leastAppAccess(levels: readonly AppAccess[]): AppAccess | null {
  return APP_ACCESS_LEVELS.find((l) => levels.includes(l.value))?.value ?? null;
}

/** Whether an app on this level may see and call a tool. */
export function appAccessAllows(access: AppAccess, tool: { kind: 'read' | 'write'; addsFile?: true }): boolean {
  if (access === 'full' || tool.kind === 'read') return true;
  return access === 'files' && tool.addsFile === true;
}
