/** The message of a thrown error, or `fallback` for anything else. */
export function errorText(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}
