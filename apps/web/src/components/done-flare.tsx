'use client';
// The done moment under theme kit `done: 'flare'` (Graphite's round 3 pick
// "done B, green flare", mock moves.js HK.done B). Wrap a row's tick in
// DoneTick and its check mark in DonePop: when the row is ticked, a flare of
// the done colour grows from the tick's centre and fades behind the tick and
// the row's words, and the check pops in. The row's frame clips the flare.
// The look and timings are lib/kit-css.ts (`[data-slot="done-flare"]`,
// `[data-done-pop]`, `[data-slot="done-face"]`), from core GRAPHITE_DONE. Under the other kits both draw
// their child as it is. Phone twin: packages/ui done-flare.tsx.
import { Check } from "@/components/ui/icons";
import { GRAPHITE_DONE, themeKit } from '@homeup/core';
import { useTheme } from '@/components/theme-provider';

/** Whether this theme ticks rows with the flare. */
export function useDoneFlare(): boolean {
  const { theme } = useTheme();
  return themeKit(theme).done === 'flare';
}

/**
 * `face`: a tick with no check of its own (a row's icon tile), by its size and
 * corner radius. While the moment plays, the done face covers it and pops in;
 * with `done` (the row is done already) it stays, still.
 * `className` styles the tick's box under the flare kit (e.g. its top margin,
 * so the flare centres on the tick, not on the margin).
 */
export function DoneTick({ play, children, face, className }: { play: boolean; children: React.ReactNode; face?: { size: number; radius: number; done?: boolean }; className?: string }) {
  const flare = useDoneFlare();
  if (!flare) return <>{children}</>;
  return (
    <span className={className ? `relative inline-flex ${className}` : 'relative inline-flex'}>
      {play && <span data-slot="done-flare" aria-hidden />}
      <span className="relative inline-flex">{children}</span>
      {face && (play || face.done) && (
        <span data-slot="done-face" data-done-pop={play ? '' : undefined} aria-hidden style={{ width: face.size, height: face.size, borderRadius: face.radius }}>
          <Check strokeWidth={3} style={{ width: face.size * GRAPHITE_DONE.ok.icon, height: face.size * GRAPHITE_DONE.ok.icon }} />
        </span>
      )}
    </span>
  );
}

export function DonePop({ play, children }: { play: boolean; children: React.ReactNode }) {
  const flare = useDoneFlare();
  if (!flare || !play) return <>{children}</>;
  return (
    <span data-done-pop="" className="inline-flex">
      {children}
    </span>
  );
}
