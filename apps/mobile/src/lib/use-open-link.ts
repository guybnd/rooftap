// A link that opens one item on a page (/contacts?open=<id>, /insurance?policy=<id>).
// A tab page stays mounted, so the link is used up as it opens: the same link
// followed again opens the item again. Web twin: apps/web/src/lib/use-open-link.ts.
import * as React from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';

export function useOpenLink(
  param: 'open' | 'tab' | 'policy' | 'focus' | 'comment' | 'compose',
  open: (id: string) => void,
  /** `ready`: the item has loaded. `delayMs`: open this much later, once the page has laid out. */
  { ready, delayMs = 0 }: { ready?: (id: string) => boolean; delayMs?: number } = {},
): void {
  const value = useLocalSearchParams<Record<string, string | string[]>>()[param];
  const id = (Array.isArray(value) ? value[0] : value) || null;
  const found = id !== null && (ready?.(id) ?? true);
  const router = useRouter();
  const useUp = React.useRef<(id: string) => void>(() => {});
  React.useEffect(() => {
    useUp.current = (linked) => {
      open(linked);
      router.setParams({ [param]: undefined });
    };
  });
  React.useEffect(() => {
    if (!id || !found) return;
    if (!delayMs) return useUp.current(id);
    const timer = setTimeout(() => useUp.current(id), delayMs);
    return () => clearTimeout(timer);
  }, [id, found, delayMs]);
}
