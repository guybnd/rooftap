'use client';

// HOUP-443: what the Assistant shows instead of a chat when it can't run:
// hosted without Plus (the full upgrade sheet is HOUP-445), no model set up on
// the server, or this month's budget used up. Native twin:
// apps/mobile/src/features/assistant/assistant-notice.tsx.
import type { AssistantErrorCode } from '@homeup/core';
import { RooftapGlyph } from '@/components/brand/rooftap-mark';
import { EmptyState } from '@/components/ui/empty-state';
import { ASSISTANT_ERROR_COPY } from '@homeup/core';

export function AssistantNotice({ code }: { code: AssistantErrorCode }) {
  const copy = ASSISTANT_ERROR_COPY[code];
  return <EmptyState icon={RooftapGlyph} title={copy.title} description={copy.description} />;
}
