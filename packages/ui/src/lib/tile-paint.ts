import * as React from 'react';
import { tilePaint, type TileColour, type TilePaint } from '@homeup/core';
import { useThemeMaterial } from '../theme/theme-provider';

/** One of the ten tile colours in the theme on screen. */
export function useTilePaint(colour: TileColour): TilePaint {
  const { pop, look, scheme } = useThemeMaterial();
  return React.useMemo(() => tilePaint(colour, { look: pop ? look : null, scheme }), [colour, pop, look, scheme]);
}
