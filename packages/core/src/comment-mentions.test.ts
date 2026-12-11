import { describe, expect, it } from 'vitest';
import {
  COMMENT_REPLY_CATEGORY,
  NO_ONE_TO_TAG,
  commentMentions,
  commentReplyFromData,
  itemReaders,
  mentionedNames,
  replyText,
  taggablePeople,
} from './comment-mentions';
import { caretAfterEdit, mentionSegments } from './mentions';
import { COMMENT_REPLY_CATEGORY as SERVER_REPLY_CATEGORY, commentReaders } from '../../../supabase/functions/_shared/notify-plans';

const profiles = {
  ava: { name: 'Ava Cohen', email: 'ava@example.com' },
  noa: { name: 'Noa', email: 'noa@example.com' },
  mia: { name: null, email: 'mia@example.com' },
};

describe('who can be tagged on an item', () => {
  it('offers everyone else in the household on a shared item, by first name', () => {
    expect(taggablePeople({}, profiles, 'ava')).toEqual([
      { name: 'mia', kind: 'member', userId: 'mia' },
      { name: 'Noa', kind: 'member', userId: 'noa' },
    ]);
  });

  it('offers nobody on a Just me item, even its owner', () => {
    expect(taggablePeople({ private: true, owner: 'ava' }, profiles, 'ava')).toEqual([]);
    expect(NO_ONE_TO_TAG).toMatch(/no one to tag/);
  });

  it('treats a private row with no owner as shared, as row-level security does', () => {
    expect(itemReaders({ private: true, owner: null }, ['ava', 'noa'])).toEqual(['ava', 'noa']);
  });

  it('never lists someone outside the household as a reader', () => {
    expect(itemReaders({ private: true, owner: 'stranger' }, ['ava', 'noa'])).toEqual([]);
  });

  it('agrees with the push function on every case', () => {
    const members = ['ava', 'noa', 'mia'];
    for (const item of [{}, { private: false, owner: 'noa' }, { private: true, owner: 'noa' }, { private: true, owner: null }, { private: true, owner: 'x' }]) {
      expect(commentReaders(item, members)).toEqual(itemReaders(item, members));
    }
  });
});

describe('the ids a comment tags', () => {
  const people = taggablePeople({}, profiles, 'ava');
  it('reads each @Name once, any case, and ignores names nobody can be tagged by', () => {
    expect(commentMentions('@noa can you let him in? @Noa @mia @Zed', people).sort()).toEqual(['mia', 'noa']);
  });
  it('does not read an email address as a tag', () => {
    expect(commentMentions('mail noa@example.com', people)).toEqual([]);
  });
  it('names a saved comment by its stored ids', () => {
    expect(mentionedNames(['noa', 'gone'], profiles)).toEqual(['Noa']);
    expect(mentionedNames(null, profiles)).toEqual([]);
  });
});

describe('drawing tags in a comment', () => {
  it('splits out each tag and keeps the rest of the text', () => {
    expect(mentionSegments('@Noa can you, @Mia? mail x@Noa', ['Noa', 'Mia'])).toEqual([
      { text: '@Noa', mention: true },
      { text: ' can you, ', mention: false },
      { text: '@Mia', mention: true },
      { text: '? mail x@Noa', mention: false },
    ]);
  });
  it('leaves text with no tagged names whole', () => {
    expect(mentionSegments('hi @Noa', [])).toEqual([{ text: 'hi @Noa', mention: false }]);
  });
});

describe('Reply from a tag push', () => {
  const data = { url: '/tasks?focus=t1', reply: { table: 'household_task_comments', fkColumn: 'household_task_id', itemId: 't1', to: 'ava', toName: 'Ava' } };
  it('reads the reply details and tags the writer back', () => {
    const reply = commentReplyFromData(data)!;
    expect(replyText(reply, '  Sure, I will be home  ')).toBe('@Ava Sure, I will be home');
    expect(replyText(reply, '   ')).toBeNull();
  });
  it('refuses a table it does not post to, or a mismatched column', () => {
    expect(commentReplyFromData({ reply: { ...data.reply, table: 'profiles' } })).toBeNull();
    expect(commentReplyFromData({ reply: { ...data.reply, fkColumn: 'cost_item_id' } })).toBeNull();
    expect(commentReplyFromData({ url: '/x' })).toBeNull();
  });
  it('uses the same category id as the push function', () => {
    expect(COMMENT_REPLY_CATEGORY).toBe(SERVER_REPLY_CATEGORY);
  });
});

describe('caretAfterEdit (phone keyboards send text and selection in either order)', () => {
  it('puts the caret just past what was typed, also mid-text', () => {
    expect(caretAfterEdit('', '@')).toBe(1);
    expect(caretAfterEdit('hi there', 'hi @there')).toBe(4);
    expect(caretAfterEdit('hi @there', 'hi there')).toBe(3);
    expect(caretAfterEdit('aa', 'aaa')).toBe(3);
  });
});
