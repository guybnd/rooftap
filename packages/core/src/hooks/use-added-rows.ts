'use client';

// The rows a person added here, for a list card's `keep`: a new row shows at once,
// also when it lands behind a long list's "Show more" cut (capRows).
import { useCallback, useState } from 'react';

export function useAddedRows(): readonly [ReadonlySet<string>, (...ids: string[]) => void] {
  const [ids, setIds] = useState<ReadonlySet<string>>(() => new Set());
  const note = useCallback((...added: string[]) => {
    if (added.length > 0) setIds((before) => new Set([...before, ...added]));
  }, []);
  return [ids, note];
}
