'use client';

// Updates (HOUP-837, Guy's pick 3): the one Updates row on a to-do and a
// policy sheet, over that item's comments table. The value is the count;
// open, the dated timeline and "Add an update". Phone twin:
// apps/mobile/src/components/waiting/updates-row.tsx.
import { useMemo } from 'react';
import { ListChecks } from "@/components/ui/icons";
import { commentLineParts, useEntityCommentCount, type CommentItemPrivacy } from '@homeup/core';
import { createClient } from '@/lib/supabase/client';
import { PropertyDetailQuote, PropertyIcon, PropertyRow } from '@/components/ui/item-sheet';
import { useDataCache } from '@/lib/data-cache';
import { EntityComments } from '@/components/entity-comments';

/** The comments table behind each kind of item. */
export const UPDATES_TABLE = {
  household_task: { table: 'household_task_comments', fkColumn: 'household_task_id' },
  insurance_policy: { table: 'insurance_policy_comments', fkColumn: 'insurance_policy_id' },
} as const;

export function UpdatesRow({
  kind,
  entityId,
  waitingSince,
  privacy,
  onChanged,
}: {
  kind: keyof typeof UPDATES_TABLE;
  entityId: string;
  waitingSince?: string | null;
  /** Who can see the item, so @ tags offer only them (HOUP-876). */
  privacy?: CommentItemPrivacy;
  onChanged?: () => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const { table, fkColumn } = UPDATES_TABLE[kind];
  const target = useMemo(() => ({ table, fkColumn, entityId }), [table, fkColumn, entityId]);
  const count = useEntityCommentCount(supabase, target);
  const { currentUserId, memberProfiles } = useDataCache();
  // S3: closed and set, the row shows the newest update in full.
  const line = commentLineParts(count, currentUserId, memberProfiles);
  return (
    <PropertyRow
      id="updates"
      leading={<PropertyIcon Icon={ListChecks} />}
      label="Updates"
      value={count.count > 0 ? String(count.count) : 'None yet'}
      valueSet={count.count > 0}
      pending={count.loading}
      detail={line ? <PropertyDetailQuote name={line.name} text={line.text} more={line.more} /> : undefined}
    >
      <EntityComments
        table={table}
        fkColumn={fkColumn}
        entityId={entityId}
        noun="update"
        waitingSince={waitingSince}
        privacy={privacy}
        itemLabel={kind === 'household_task' ? 'to-do' : 'policy'}
        onChanged={() => {
          count.refresh();
          onChanged?.();
        }}
      />
    </PropertyRow>
  );
}
