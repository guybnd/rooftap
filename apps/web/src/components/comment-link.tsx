'use client';

// Opens an item's comments from a comment push (`?focus=<item>&comment=<comment>`),
// as soon as the item is loaded, whether or not its row is drawn. A page whose
// items hold comments mounts it once. Phone twin: apps/mobile/src/components/comment-link.tsx.
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { commentLinkOpener, type CommentKind, type CommentLinkItem } from '@homeup/core';
import { useOpenLink } from '@/lib/use-open-link';

interface CommentLinkProps {
  kind: CommentKind;
  items: readonly CommentLinkItem[];
}

export function CommentLink(props: CommentLinkProps) {
  // useSearchParams needs a Suspense boundary for the static build.
  return (
    <Suspense fallback={null}>
      <CommentLinkInner {...props} />
    </Suspense>
  );
}

function CommentLinkInner({ kind, items }: CommentLinkProps) {
  const focus = useSearchParams().get('focus');
  const link = commentLinkOpener(kind, items, focus);
  useOpenLink('comment', link.open, link.ready);
  return null;
}
