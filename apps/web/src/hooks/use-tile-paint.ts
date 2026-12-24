"use client";

import { useMemo } from "react";
import { isPopTheme, themeHueScheme, themeKit, tilePaint, type TileColour, type TilePaint } from "@homeup/core";
import { useTheme } from "@/components/theme-provider";

/** One of the ten tile colours in the theme on screen. */
export function useTilePaint(colour: TileColour): TilePaint {
  const { theme } = useTheme();
  return useMemo(() => tilePaint(colour, { look: isPopTheme(theme) ? themeKit(theme).look : null, scheme: themeHueScheme(theme) }), [colour, theme]);
}
