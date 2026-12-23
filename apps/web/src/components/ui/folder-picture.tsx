"use client";

// A Documents folder as it is drawn everywhere (HOUP-1127): one svg of core's
// shapes (folderPictureShapes) in the folder's own colour. Phone twin:
// FolderPicture in @homeup/ui.
import { memo, useMemo } from "react";
import {
  FOLDER_GLYPHS,
  FOLDER_PICTURE,
  folderPaint,
  folderPictureShapes,
  isPopTheme,
  themeHueScheme,
  themeKit,
  type FolderColour,
  type FolderFace,
  type FolderIcon,
  type FolderPaint,
} from "@homeup/core";
import { useTheme } from "@/components/theme-provider";

/** A folder colour in the theme on screen. */
export function useFolderPaint(colour: FolderColour): FolderPaint {
  const { theme } = useTheme();
  return useMemo(() => folderPaint(colour, { look: isPopTheme(theme) ? themeKit(theme).look : null, scheme: themeHueScheme(theme) }), [colour, theme]);
}

export interface FolderPictureProps extends FolderFace {
  /** The drawn width in px; the height follows (76 by 62). */
  size?: number;
  /** Something is in it: a sheet of paper shows. */
  filled?: boolean;
  className?: string;
}

export const FolderPicture = memo(function FolderPicture({ icon, colour, size = 38, filled = true, className }: FolderPictureProps) {
  const paint = useFolderPaint(colour);
  const { width, height } = FOLDER_PICTURE;
  return (
    <svg aria-hidden width={size} height={Math.round((size * height) / width)} viewBox={`0 0 ${width} ${height}`} className={className} strokeLinecap="round" strokeLinejoin="round">
      {folderPictureShapes({ icon, colour }, paint, { filled, size }).map((s) => (
        <path key={s.key} d={s.d} fill={s.fill} stroke={s.stroke} strokeWidth={s.strokeWidth} transform={s.transform} />
      ))}
    </svg>
  );
});

/** One folder picture on its own, for the picker's buttons. Wears the text colour around it unless it gets one. */
export function FolderGlyph({ icon, size = 20, color = "currentColor" }: { icon: FolderIcon; size?: number; color?: string }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
      <path d={FOLDER_GLYPHS[icon]} />
    </svg>
  );
}
