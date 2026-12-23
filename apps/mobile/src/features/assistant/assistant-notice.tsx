// HOUP-443: what the Assistant shows instead of a chat when it can't run:
// hosted without Plus (the full upgrade sheet is HOUP-445), no model set up on
// the server, or this month's budget used up.
// Web twin: apps/web/src/app/assistant/assistant-notice.tsx.
import type { AssistantErrorCode } from '@homeup/core';
import type { IconComponent } from '@homeup/ui/src/icons';
import { RooftapGlyph } from '@/components/brand/rooftap-mark';
import { EmptyState } from '@homeup/ui';
import { ASSISTANT_ERROR_COPY } from '@homeup/core';

export function AssistantNotice({ code }: { code: AssistantErrorCode }) {
  const copy = ASSISTANT_ERROR_COPY[code];
  return <EmptyState icon={RooftapGlyph as unknown as IconComponent} title={copy.title} description={copy.description} />;
}
