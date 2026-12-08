// The edge light (theme kit `glow: 'edge'`, Graphite's "Edge light"): a
// card's section hue lights its top left corner and a line along its top
// edge, fades in just after the page arrives, and breathes on the Now card.
// The look is lib/kit-css.ts, from core GRAPHITE_GLOW; under any other kit
// the span is hidden. Put it first inside a card; the card stays the
// stacking root, so the light sits under the card's content.
// Phone twin: packages/ui edge-light.tsx.
import { sectionHue } from "@homeup/core";

export function EdgeLight({ sectionId, breathe }: { sectionId: string; breathe?: boolean }) {
  return <span aria-hidden className="edge-light" data-hue={sectionHue(sectionId)} data-breathe={breathe ? "" : undefined} />;
}
