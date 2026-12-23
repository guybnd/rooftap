// Opens an item's comments from a comment push (`?focus=<item>&comment=<comment>`),
// as soon as the item is loaded, whether or not its row is drawn. A screen whose
// items hold comments mounts it once. Web twin: apps/web/src/components/comment-link.tsx.
import { useLocalSearchParams } from 'expo-router';
import { commentLinkOpener, type CommentKind, type CommentLinkItem } from '@homeup/core';
import { useOpenLink } from '@/lib/use-open-link';

export function CommentLink({ kind, items }: { kind: CommentKind; items: readonly CommentLinkItem[] }) {
  const { focus } = useLocalSearchParams<{ focus?: string }>();
  const link = commentLinkOpener(kind, items, focus);
  useOpenLink('comment', link.open, { ready: link.ready });
  return null;
}
