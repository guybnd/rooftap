"use client";

import { POP_LOOKS, themeKit, type PopLook } from "@homeup/core";
import { useTheme } from "@/components/theme-provider";

/**
 * The colour roles of the theme that is painting (core pop-look.ts), for a
 * part that sets a colour in code. A CSS rule reads the same roles as
 * `var(--look-*)`. A theme with no look of its own gets Pop's day roles, which
 * its parts never draw.
 */
export function usePopLook(): PopLook {
  const { theme } = useTheme();
  return themeKit(theme).look ?? POP_LOOKS.day;
}
