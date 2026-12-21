// A meter's track. Off Pop it is the plain View the caller describes (H3: a
// thin local meter). Under Pop it is the mock's chunky bar: an ink outline,
// a pale track hatched with thin diagonal lines for the part still to come,
// and (through useMeterFill) a fill in the page colour with an ink edge.
import * as React from 'react';
import { View, type LayoutChangeEvent, type ViewProps, type ViewStyle } from 'react-native';
import { POP_INK, POP_STATUS, VAPOR, type PopStatus } from '@homeup/core';
import { useThemeMaterial } from '../theme/theme-provider';
import { usePopPage } from '../theme/sketch';
import { METER_MAX_STRIPES, meterStripeCount } from '../lib/meter-stripes';
const POP_TRACK: ViewStyle = { height: 12, borderWidth: 2, borderColor: POP_INK, borderRadius: 999, backgroundColor: '#FFFFFF', overflow: 'hidden' };
const POP_TRACK_NIGHT: ViewStyle = { ...POP_TRACK, borderColor: VAPOR.ink, backgroundColor: VAPOR.panel };
const HATCH_ROW: ViewStyle = { position: 'absolute', top: -6, bottom: -6, left: -6, flexDirection: 'row', gap: 4 };
const STRIPE: ViewStyle = { width: 1.5, height: '100%', backgroundColor: 'rgba(22,22,22,0.28)', transform: [{ rotate: '35deg' }] };
const STRIPE_NIGHT: ViewStyle = { ...STRIPE, backgroundColor: 'rgba(234,220,255,0.35)' };

/** True under Pop, where meters are chunky outlined bars. */
export function usePopMeter(): boolean {
  return useThemeMaterial().pop;
}

/**
 * The style for a meter's single-tone fill: the page colour with an ink
 * edge under Pop (mint at night), else undefined so the caller's class wins.
 */
export function useMeterFill(): ViewStyle | undefined {
  const { pop } = useThemeMaterial();
  const page = usePopPage();
  if (!pop) return undefined;
  return {
    backgroundColor: page.night ? VAPOR.mint : page.page,
    borderRightWidth: 2,
    borderColor: page.night ? VAPOR.ink : POP_INK,
    borderRadius: 0,
  };
}

/** Pop: a status meter's fill (teal, yellow or red, same day and night), else undefined. */
export function usePopStatusFill(status: PopStatus): ViewStyle | undefined {
  const fill = useMeterFill();
  return fill && { ...fill, backgroundColor: POP_STATUS[status] };
}

export function MeterTrack({ style, children, heightPx, onLayout, ...props }: ViewProps & { /** Pop: a bar of its own height (Home's chips: 10). */ heightPx?: number }) {
  const { pop, scheme } = useThemeMaterial();
  // Only the stripes the track can show (the rest are clipped): about a dozen
  // on a row meter, not the old fixed 90. Before its first layout it draws them all.
  const [stripes, setStripes] = React.useState(METER_MAX_STRIPES);
  const night = scheme === 'dark';
  const measure = React.useCallback(
    (e: LayoutChangeEvent) => {
      const { width, height } = e.nativeEvent.layout;
      setStripes(meterStripeCount(width, height));
      onLayout?.(e);
    },
    [onLayout]
  );
  const hatch = React.useMemo(
    () =>
      pop ? (
        <View style={HATCH_ROW} pointerEvents="none">
          {Array.from({ length: stripes }, (_, i) => (
            <View key={i} style={night ? STRIPE_NIGHT : STRIPE} />
          ))}
        </View>
      ) : null,
    [pop, stripes, night]
  );
  if (!pop) return <View style={style} onLayout={onLayout} {...props}>{children}</View>;
  return (
    <View style={[style, night ? POP_TRACK_NIGHT : POP_TRACK, heightPx != null && { height: heightPx }]} onLayout={measure} {...props}>
      {hatch}
      {children}
    </View>
  );
}
