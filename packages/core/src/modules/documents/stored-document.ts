import type { Observable } from '@legendapp/state';
import { documents$ } from '../../data/stores';
import type { Document } from '../../types';

/** A file's row as the store holds it now, for code that waited and must look again. A copy: a patch changes the store's own object in place. */
export function storedDocument(groupId: string | null, id: string): Document | undefined {
  const row = (documents$(groupId) as unknown as Record<string, Observable<Document | undefined>>)[id].peek();
  return row && !row.deleted ? { ...row } : undefined;
}
