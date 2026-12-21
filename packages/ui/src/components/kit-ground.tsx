// The theme kit's lit ground (core theme-kit.ts `ground`): a slow fall from
// the top colour to the ground colour, under a faint light just above the
// top of the page. Graphite wears it; every other theme's kit has none, so
// this draws nothing there. The tab ground and every screen root paint it,
// the same way they paint the texture.
import * as React from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { GlowSvg } from '../primitives/glow-svg';
import { useThemeMaterial } from '../theme/theme-provider';

export function KitGround() {
  const ground = useThemeMaterial().kit.ground;
  const { width } = useWindowDimensions();
  const fill = React.useMemo(() => (ground ? [StyleSheet.absoluteFill, { experimental_backgroundImage: ground.fill }] : null), [ground]);
  if (!ground || !fill) return null;
  const light = ground.light;
  return (
    <>
      <View pointerEvents="none" style={fill} />
      {light ? (
        // The light's ellipse reaches `ry + cy` px down the page; only that band is drawn.
        <GlowSvg pointerEvents="none" width={width} height={Math.max(0, light.ry + light.cy)} style={styles.light}>
          <Defs>
            <RadialGradient id="kit-ground-light" cx={width / 2} cy={light.cy} rx={light.rx} ry={light.ry} gradientUnits="userSpaceOnUse">
              <Stop offset={0} stopColor="#ffffff" stopOpacity={light.alpha} />
              <Stop offset={light.stop} stopColor="#ffffff" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect x={0} y={0} width={width} height={Math.max(0, light.ry + light.cy)} fill="url(#kit-ground-light)" />
        </GlowSvg>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({ light: { position: 'absolute', top: 0, left: 0 } });
