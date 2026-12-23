'use client';

// useOpenLink for a page without a Suspense boundary of its own, which
// useSearchParams needs for the static build. Mount it once on the page.
import { Suspense } from 'react';
import { useOpenLink } from '@/lib/use-open-link';

type Props = { param: Parameters<typeof useOpenLink>[0]; onOpen: (id: string) => void; ready?: (id: string) => boolean };

export function OpenLink(props: Props) {
  return (
    <Suspense fallback={null}>
      <Opener {...props} />
    </Suspense>
  );
}

function Opener({ param, onOpen, ready }: Props) {
  useOpenLink(param, onOpen, ready);
  return null;
}
