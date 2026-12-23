'use client';

// Under a chat, for both apps' ThreadFooter: whether it can be written in,
// what the text box says, whom it can tag and how long a quick ask stays open.

import { useMemo } from 'react';
import type { GroupMember } from '../../types';
import type { MemberProfiles } from '../../household-people';
import { moduleHelper } from '../../module-helpers';
import { useBriefOnShow } from '../../use-helper-brief';
import { mentionOptions } from './assistant-mentions';
import { minutesLeft } from './assistant-view';
import type { AssistantThread } from './assistant-thread';

export function useThreadFooter({
  thread,
  offline,
  groupMembers,
  memberProfiles,
  currentUserId,
}: {
  thread: AssistantThread;
  offline: boolean;
  groupMembers: GroupMember[];
  memberProfiles: MemberProfiles;
  currentUserId: string | null;
}) {
  const { conversation, kind, blocked, helper } = thread;
  const briefOnShow = useBriefOnShow(thread);
  // A helper chat the household shares answers every message, so it needs no tags.
  const room = kind === 'household' && !helper;
  const mentions = useMemo(
    () => (room ? mentionOptions(groupMembers, memberProfiles, currentUserId) : undefined),
    [room, groupMembers, memberProfiles, currentUserId],
  );
  const closed = thread.closed || blocked === 'assistant_conversation_closed';
  const left = conversation && !thread.closed ? minutesLeft(conversation) : null;
  const placeholder = room
    ? 'Message the household, tag @Rooftap to ask it'
    : helper
      ? kind === 'household'
        ? 'Ask the helper, everyone at home sees it'
        : `Ask the ${moduleHelper(helper)?.label ?? 'helper'}`
      : conversation
        ? 'Ask a follow-up'
        : 'Ask Rooftap anything';
  return {
    /** Why the chat can't be used now, for its notice. */
    notice: blocked && blocked !== 'assistant_conversation_closed' ? blocked : null,
    /** A quick ask past its quiet time. */
    closed,
    /** Nothing said yet: the composer names the screen behind the pop-up. */
    fresh: !thread.messages.length && !thread.loading,
    /** The helper whose asks sit above the text box, while its brief is on show. */
    asks: helper && briefOnShow ? helper : null,
    asksDisabled: offline || !!blocked,
    placeholder,
    disabled: offline || blocked === 'assistant_requires_plus' || (blocked === 'assistant_not_configured' && !room),
    mentions,
    /** Said under the box while a quick ask still takes follow-ups. */
    leftNote: left != null && left > 0 ? `Takes follow-ups for ${left} more min. Pin it to keep it as a chat.` : null,
  };
}
