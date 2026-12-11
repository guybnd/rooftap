import type { GraffitiColors, GraffitiPart } from "@homeup/core";

// One doodle's strokes and dots (core pop-graffiti.ts), for the site's margin
// doodles and the app's page graffiti alike. No theme or app state here, so
// the static site can import it.

/** A doodle's strokes and dots. `colors` may be CSS values, such as `var(--pc)`. */
export function GraffitiParts({ parts, colors }: { parts: readonly GraffitiPart[]; colors: GraffitiColors }) {
  return (
    <>
      {parts.map((p, i) =>
        "d" in p ? (
          <path key={i} d={p.d} stroke={colors[p.stroke]} strokeWidth={p.width} opacity={p.opacity} />
        ) : (
          <circle
            key={i}
            cx={p.cx}
            cy={p.cy}
            r={p.r}
            fill={colors[p.fill]}
            stroke={p.stroke ? colors[p.stroke] : undefined}
            strokeWidth={p.width}
            opacity={p.opacity}
          />
        ),
      )}
    </>
  );
}
