'use client';

// HOUP-876: a comment box's draft with @ tags, shared by the web and phone
// EntityComments so both offer the same list and send the same tags. The
// platforms only draw the box and the list; the rules are mentions.ts and
// comment-mentions.ts.

import { useCallback, useMemo, useState } from 'react';
import { insertMention, mentionAt, suggestMentions, type MentionOption } from '../mentions';
import { commentMentions } from '../comment-mentions';

export interface CommentMentionDraft {
  text: string;
  /** Where the caret is; the box reports it on every change and selection move. */
  caret: number;
  /** Change the text, with the caret when the platform knows it (end of text otherwise). */
  setText: (text: string, caret?: number) => void;
  setCaret: (caret: number) => void;
  /** The caret sits in an @word: show the list, or the "no one to tag" line when it is empty. */
  open: boolean;
  /** The people to offer for the @word being typed. */
  suggestions: MentionOption[];
  /** Put "@Name " in place of the @word; returns the caret after it. */
  choose: (person: MentionOption) => number;
  /** Hide the list until the next keystroke (Escape). */
  dismiss: () => void;
  /** Ids of the people the text tags, for the comment's `mentions`. */
  mentions: string[];
}

export function useMentionDraft(
  people: readonly MentionOption[],
  enabled = true,
  /** Show the "no one to tag" line when nobody can be tagged: only for a Just me item, not while members load. */
  explainEmpty = false
): CommentMentionDraft {
  const [text, setTextState] = useState('');
  const [caret, setCaretState] = useState(0);
  const [dismissed, setDismissed] = useState(false);

  const setText = useCallback((next: string, nextCaret?: number) => {
    setTextState(next);
    setCaretState(nextCaret ?? next.length);
    setDismissed(false);
  }, []);
  const setCaret = useCallback((next: number) => setCaretState(next), []);

  const draft = enabled && !dismissed ? mentionAt(text, caret) : null;
  const suggestions = useMemo(
    () => (draft ? suggestMentions([...people], draft.query) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [people, draft?.start, draft?.query]
  );

  const choose = useCallback(
    (person: MentionOption) => {
      const at = mentionAt(text, caret);
      if (!at) return caret;
      const next = insertMention(text, at, caret, person);
      setTextState(next.text);
      setCaretState(next.caret);
      return next.caret;
    },
    [text, caret]
  );

  const mentions = useMemo(() => (enabled ? commentMentions(text, people) : []), [text, people, enabled]);

  return {
    text,
    caret,
    setText,
    setCaret,
    // A finished tag (suggestMentions returns nothing for "@Noa" typed in full)
    // closes the list when someone can be tagged; on a Just me item the line explains why.
    open: !!draft && (suggestions.length > 0 || (explainEmpty && people.length === 0)),
    suggestions,
    choose,
    dismiss: () => setDismissed(true),
    mentions,
  };
}
