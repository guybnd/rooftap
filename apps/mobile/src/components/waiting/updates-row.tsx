// Updates (HOUP-837, Guy's pick 3): the one Updates row on a to-do and a
// policy sheet, over that item's comments table. The value is the count;
// open, the dated timeline and "Add an update". Web twin:
// apps/web/src/components/waiting/updates-row.tsx.
import * as React from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ListChecks } from '@homeup/ui/src/icons';
import { commentLineParts, useEntityCommentCount, type CommentItemPrivacy } from '@homeup/core';
import { EntityComments, PropertyDetailQuote, PropertyIcon, PropertyRow, memoRow } from '@homeup/ui';
import { useDataCache } from '@/lib/data-cache';
import { getCurrentSupabaseClient } from '@/lib/supabase-client';

/** The comments table behind each kind of item. */
export const UPDATES_TABLE = {
  household_task: { table: 'household_task_comments', fkColumn: 'household_task_id' },
  insurance_policy: { table: 'insurance_policy_comments', fkColumn: 'insurance_policy_id' },
} as const;

/** Draws again only when what it shows changes (ui memoRow), not on every render of the screen around it. */
export const UpdatesRow = memoRow(UpdatesRowView);

function UpdatesRowView({
  kind,
  entityId,
  waitingSince,
  privacy,
  onChanged,
  supabase,
}: {
  kind: keyof typeof UPDATES_TABLE;
  entityId: string;
  waitingSince?: string | null;
  /** Who can see the item, so @ tags offer only them (HOUP-876). */
  privacy?: CommentItemPrivacy;
  onChanged?: () => void;
  /** Defaults to the signed-in client. */
  supabase?: SupabaseClient;
}) {
  const { currentUserId, memberProfiles } = useDataCache();
  const client = supabase ?? getCurrentSupabaseClient();
  const { table, fkColumn } = UPDATES_TABLE[kind];
  const target = React.useMemo(() => ({ table, fkColumn, entityId }), [table, fkColumn, entityId]);
  const count = useEntityCommentCount(client, target);
  // S3: closed and set, the row shows the newest update in full, the way a row's comment line does.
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
        supabase={client}
        currentUserId={currentUserId}
        memberProfiles={memberProfiles}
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
