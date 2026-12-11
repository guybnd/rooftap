// Pop graffiti (pick page "Texture and graffiti", graffiti A, HOUP-889): the
// website's margin doodles on the ground behind every page, in the page's
// colours. Shapes and spots are core data (pop-graffiti.ts), the same the web
// draws. One still layer on the tab ground (TabGround), drawn
// once per page and screen size: nothing on it moves or redraws on scroll,
// and no row draws its own.
import * as React from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, G, Path } from 'react-native-svg';
import {
  POP_GRAFFITI_BOX,
  popGraffitiColors,
  popGraffitiPlacements,
  popGraffitiShape,
  sectionHue,
  usePopGraffiti,
  type GraffitiColors,
  type GraffitiPart,
} from '@homeup/core';
import { useThemeMaterial } from '../theme/theme-provider';

function Parts({ parts, colors }: { parts: readonly GraffitiPart[]; colors: GraffitiColors }) {
  return (
    <>
      {parts.map((p, i) =>
        'd' in p ? (
          <Path key={i} d={p.d} stroke={colors[p.stroke]} strokeWidth={p.width} opacity={p.opacity} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        ) : (
          <Circle
            key={i}
            cx={p.cx}
            cy={p.cy}
            r={p.r}
            fill={colors[p.fill]}
            stroke={p.stroke ? colors[p.stroke] : undefined}
            strokeWidth={p.width}
            opacity={p.opacity}
          />
        )
      )}
    </>
  );
}

/** Whether this device draws graffiti now: a graffiti theme and the Appearance switch on. */
export function useGraffitiOn(): boolean {
  const material = useThemeMaterial();
  const on = usePopGraffiti();
  return on && material.graffiti;
}

/** The doodles of the page `sectionId` names, filling the screen behind its content. */
export const PageGraffiti = React.memo(function PageGraffiti({ sectionId }: { sectionId: string | null }) {
  const on = useGraffitiOn();
  const { width, height } = useWindowDimensions();
  // The page starts under the status bar (its scrim covers the clock), so the spots do too, as in the mock.
  const top = useSafeAreaInsets().top;
  if (!on || !sectionId) return null;
  const colors = popGraffitiColors(sectionHue(sectionId));
  const spots = popGraffitiPlacements(sectionId, width, height - top);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top, left: 0, right: 0, bottom: 0, overflow: 'hidden' }}>
      {spots.map((s, i) => {
        const h = (s.size * POP_GRAFFITI_BOX.h) / POP_GRAFFITI_BOX.w;
        return (
          <Svg
            key={i}
            width={s.size}
            height={h}
            viewBox={`0 0 ${POP_GRAFFITI_BOX.w} ${POP_GRAFFITI_BOX.h}`}
            style={{ position: 'absolute', left: s.x, top: s.y, transform: [{ rotate: `${s.rot}deg` }] }}
          >
            <G>
              <Parts parts={popGraffitiShape(s.side, s.shape)} colors={colors} />
            </G>
          </Svg>
        );
      })}
    </View>
  );
});
