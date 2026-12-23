// What the web and phone screens of the Assistant share: labels, options, tones, prop
// types and small helpers. One copy, so a change lands on both
// (apps/web/src/lib/twin-code.test.ts keeps it so).
import type { AssistantErrorCode } from './assistant-api';
import type { ProposalState } from './assistant';
import type { ReplyItemRow } from '../../assistant-reply-items';

export const ASSISTANT_ERROR_COPY: Record<AssistantErrorCode, { title: string; description: string }> = {
  assistant_requires_plus: {
    title: 'The assistant comes with Plus',
    description: 'Rooftap Plus includes the assistant, with a monthly allowance. Self-hosted servers always include it.',
  },
  assistant_not_configured: {
    title: 'No AI model set up yet',
    description:
      'Whoever runs this server can add a model key (Gemini, OpenRouter, OpenAI, Anthropic) or point it at a local model. See the self-hosting guide.',
  },
  assistant_budget_reached: {
    title: "This month's assistant budget is used up",
    description: "It starts again next month. An owner can raise the household budget in Settings > Assistant, or add the household's own AI key in Settings > AI keys.",
  },
  assistant_conversation_closed: {
    title: 'This quick ask has closed',
    description: 'Start a new one from the Assistant.',
  },
  assistant_photos_unsupported: {
    title: "This model can't look at photos",
    description: 'An owner can pick a model that reads photos in Settings > Assistant.',
  },
};

export const PROPOSAL_STATE_LABEL: Record<ProposalState, string> = { pending: 'Waiting', confirmed: 'Approved', declined: 'Not done', expired: 'Expired' };

export const REPLY_ITEM_LABEL: Record<ReplyItemRow['kind'], string> = {
  recipe: 'Recipe',
  checklist: 'Checklist',
  watch: 'Watch',
  scout: 'Scout',
  listing: 'Listing',
};

export const UNDOABLE_CHANGE_KINDS = new Set(['tasks', 'groceries', 'costs', 'setup']);

/** A titled group's header link ("Re-add all"), for the helper's brief. */
export interface ChangeGroupAction {
  label: string;
  run: () => void;
}
