// A meter's track. Off Pop it is the plain View the caller describes (H3: a
// thin local meter). Under Pop it is the mock's chunky bar: an ink outline,
// a pale track hatched with thin diagonal lines for the part still to come,
// and (through useMeterFill) a fill in the page colour with an ink edge.
import * as React from 'react';
import { View, type LayoutChangeEvent, type ViewProps, type ViewStyle } from 'react-native';
import { POP_STATUS, type PopStatus } from '@homeup/core';
import { useThemeMaterial } from '../theme/theme-provider';
import { usePopPage } from '../theme/sketch';
import { cacheByLook } from '../lib/key-cache';
import { METER_MAX_STRIPES, meterStripeCount } from '../lib/meter-stripes';
const popTrack = cacheByLook((look): ViewStyle => ({ height: 12, borderWidth: 2, borderColor: look.ink, borderRadius: 999, backgroundColor: look.panel, overflow: 'hidden' }));
const HATCH_ROW: ViewStyle = { position: 'absolute', top: -6, bottom: -6, left: -6, flexDirection: 'row', gap: 4 };
const popStripe = cacheByLook((look): ViewStyle => ({ width: 1.5, height: '100%', backgroundColor: look.hatch, transform: [{ rotate: '35deg' }] }));

/** True under Pop, where meters are chunky outlined bars. */
export function usePopMeter(): boolean {
  return useThemeMaterial().pop;
}

/**
 * The style for a meter's single-tone fill: the page colour with an ink
 * edge under Pop (mint at night), else undefined so the caller's class wins.
 * `done`: the colour of a ticked box, for a meter of finished things.
 */
export function useMeterFill(done = false): ViewStyle | undefined {
  const { pop } = useThemeMaterial();
  const page = usePopPage();
  if (!pop) return undefined;
  return {
    backgroundColor: done ? page.look.ticked : page.tints.meter,
    borderRightWidth: 2,
    borderColor: page.look.ink,
    borderRadius: 0,
  };
}

/** Pop: a status meter's fill (teal, yellow or red, same day and night), else undefined. */
export function usePopStatusFill(status: PopStatus): ViewStyle | undefined {
  const fill = useMeterFill();
  return fill && { ...fill, backgroundColor: POP_STATUS[status] };
}

export function MeterTrack({ style, children, heightPx, onLayout, ...props }: ViewProps & { /** Pop: a bar of its own height (Home's chips: 10). */ heightPx?: number }) {
  const { pop, look } = useThemeMaterial();
  // Only the stripes the track can show (the rest are clipped): about a dozen
  // on a row meter, not the old fixed 90. Before its first layout it draws them all.
  const [stripes, setStripes] = React.useState(METER_MAX_STRIPES);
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
            <View key={i} style={popStripe(look)} />
          ))}
        </View>
      ) : null,
    [pop, stripes, look]
  );
  if (!pop) return <View style={style} onLayout={onLayout} {...props}>{children}</View>;
  return (
    <View style={[style, popTrack(look), heightPx != null && { height: heightPx }]} onLayout={measure} {...props}>
      {hatch}
      {children}
    </View>
  );
}
