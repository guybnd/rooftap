'use client';

// One chat inside the pop-up, for both apps: the thread, its title and status,
// the list of chats it swaps for, the chats it can hop to, and the reply that
// lands while it waits as a pill or a bubble. The apps pass their API client,
// toasts and page, and keep the card and its header.

import { useEffect, useRef, useState } from 'react';
import { deleteConversation } from '../../archive-undo';
import { useAwakeInterval } from '../../hooks/use-awake-interval';
import { useModules } from '../../modules-store';
import { announceAnswer } from './assistant-answers';
import type { AssistantConversation } from './assistant-api';
import { openAssistantPopup } from '../../assistant-door';
import { useAssistantThread, type ThreadHost, type ThreadOptions, type ThreadTarget } from './assistant-thread';
import { popupStatus, popupTitle } from './assistant-view';
import { chatChoices, moduleHelper, type ChatChoice } from '../../module-helpers';
import type { AssistantEdgePace } from '../../brand-mark';
import { usePopupThreadLifecycle, type AssistantPopupState } from './use-assistant-screens';

/** What the pop-up hands the chat inside it (useAssistantPopupState). */
export interface PopupThreadProps {
  open: boolean;
  target: ThreadTarget;
  ask?: string;
  back: AssistantPopupState['back'];
  onMinimize: () => void;
  /** A tap in the chat opened another page: put the chat away and offer it back. */
  onNavigateAway: () => void;
  onDismissBack: () => void;
  onFresh: () => void;
  onConversation: (c: AssistantConversation | null) => void;
}

export type PopupThreadHost = Omit<ThreadHost, 'presence' | 'onAway'> & {
  /** The app or the browser tab is in front. */
  inFront: () => boolean;
  /** Opens an app route. */
  go: (path: string) => void;
};

/** Opens the chat a chip or a menu row stands for, where it was left. */
export function openChatChoice(choice: ChatChoice): void {
  openAssistantPopup(choice.helper ? { helper: choice.helper } : { plain: true });
}

/** A chip has room for "Groceries", not for "Groceries helper". */
export function chatChipLabel(choice: ChatChoice): string {
  return (choice.helper && moduleHelper(choice.helper)?.label.replace(/ helper$/, '')) || choice.label;
}

export function usePopupThread(props: PopupThreadProps, host: PopupThreadHost, options?: ThreadOptions) {
  const { open, target, ask, back, onMinimize, onDismissBack, onFresh, onConversation } = props;
  const { inFront, go, ...rest } = host;
  const { api } = host;
  const modules = useModules();

  // Read when an answer lands, long after the render that asked for it.
  const latest = useRef({ open, back });
  useEffect(() => {
    latest.current = { open, back };
  }, [open, back]);

  // A reply that lands while the chat waits as a pill or bubble lights a dot
  // on it, instead of a banner. It goes out when the chat opens.
  const [waiting, setWaiting] = useState(false);
  useEffect(() => {
    if (open) setWaiting(false);
  }, [open]);

  const thread = useAssistantThread(
    target,
    {
      ...rest,
      presence: () => (!inFront() ? 'background' : latest.current.open ? 'here' : 'away'),
      onAway: (answer) => {
        if (!latest.current.back) return announceAnswer(answer);
        setWaiting(true);
        // Seen here, so no push follows.
        void api.markRead(answer.conversation.id, { seen: true }).catch(() => {
          // The chat stays unread until it opens, which marks it again.
        });
      },
    },
    options,
  );
  const { conversation, loadError, send, reload } = thread;
  usePopupThreadLifecycle({ open, ask, conversation, loadError, send, reload, onConversation });

  // The header's chats button swaps the thread for the list of chats; picking one opens it here.
  const [showChats, setShowChats] = useState(false);
  const [listening, setListening] = useState(false);
  // Re-read each minute so a quick ask's "more min" counts down while the pop-up is open.
  const [, setMinute] = useState(0);
  useAwakeInterval(() => setMinute((n) => n + 1), 60_000, open && conversation?.kind === 'quick');

  const helper = conversation?.helper ?? target.helper ?? null;
  const choices = modules.server('assistant.helpers') ? chatChoices((id) => modules.isEnabled(id)) : [];
  const leaveFor = (path: string) => {
    onMinimize();
    go(path);
  };
  const pace: AssistantEdgePace = thread.thinking ? 'thinking' : listening ? 'listening' : 'rest';

  return {
    thread,
    conversation,
    helper,
    title: popupTitle(showChats, conversation, target.id, helper),
    status: showChats ? null : listening ? 'Listening' : popupStatus(conversation, target.id, new Date(), helper),
    pace,
    /** The chats it can hop between (Rooftap and each helper that is on). */
    choices,
    /** The strip of chats under the header shows. */
    canHop: !showChats && choices.length > 1,
    setListening,
    chats: {
      shown: showChats,
      toggle: () => setShowChats((v) => !v),
      pick: (id: string) => {
        setShowChats(false);
        if (id !== conversation?.id) openAssistantPopup({ conversationId: id });
      },
      all: () => leaveFor('/assistant'),
    },
    /** Deletes this chat, then starts a fresh one. Null for the household thread and before the first message. */
    remove:
      !showChats && conversation && conversation.kind !== 'household'
        ? () =>
            // A delete can be taken back on servers that have archiving.
            void (modules.server('assistant.archive') ? deleteConversation(api, conversation) : thread.remove()).then((gone) => gone && onFresh())
        : null,
    /** Opens this chat on its own page. Null while there is nothing to open. */
    expand: !showChats && conversation ? () => leaveFor(`/assistant/${conversation.id}`) : null,
    /** A new chat is ready to type in: no helper brief to read and no ask on its way. */
    typeFirst: target.id === 'new' && !target.helper && !ask,
    /** The pill or bubble that offers the chat back while it is put away. */
    backProps:
      !open && back
        ? {
            mode: back,
            label: popupTitle(false, conversation, target.id, helper) || 'Rooftap',
            helper,
            working: thread.thinking,
            waiting,
            choices,
            onOpen: () => openAssistantPopup(),
            onDismiss: onDismissBack,
          }
        : null,
  };
}

export type BackToChatProps = NonNullable<ReturnType<typeof usePopupThread>['backProps']>;
