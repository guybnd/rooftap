"use client";

import type { CommentItemPrivacy } from "@homeup/core";
import { EntityComments } from "@/components/entity-comments";

interface SetupItemCommentsProps {
  itemId: string;
  onChanged?: () => void;
  /** HOUP-876: a Just me item, and whose it is, so @ offers only who can see it. */
  privacy?: CommentItemPrivacy;
}

export function SetupItemComments({ itemId, onChanged, privacy }: SetupItemCommentsProps) {
  return (
    <EntityComments
      table="setup_item_comments"
      fkColumn="setup_item_id"
      entityId={itemId}
      onChanged={onChanged}
      privacy={privacy}
      itemLabel="item"
    />
  );
}
