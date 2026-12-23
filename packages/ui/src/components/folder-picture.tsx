// A Documents folder as it is drawn everywhere (HOUP-1127): its back, a sheet
// of paper when something is in it, and the front with its picture, in the
// folder's own colour. One Svg of core's shapes (folderPictureShapes), so a
// folder costs a card one drawing and not a stack of icon views. Web twin:
// apps/web/src/components/ui/folder-picture.tsx.
import * as React from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { FOLDER_GLYPHS, FOLDER_PICTURE, folderPaint, folderPictureShapes, type FolderColour, type FolderFace, type FolderIcon, type FolderPaint } from '@homeup/core';
import { useThemeMaterial } from '../theme/theme-provider';

/** A folder colour in the theme on screen. */
export function useFolderPaint(colour: FolderColour): FolderPaint {
  const { pop, look, scheme } = useThemeMaterial();
  return React.useMemo(() => folderPaint(colour, { look: pop ? look : null, scheme }), [colour, pop, look, scheme]);
}

export interface FolderPictureProps extends FolderFace {
  /** The drawn width in px; the height follows (76 by 62). */
  size?: number;
  /** Something is in it: a sheet of paper shows. */
  filled?: boolean;
}

export const FolderPicture = React.memo(function FolderPicture({ icon, colour, size = 38, filled = true }: FolderPictureProps) {
  const paint = useFolderPaint(colour);
  const shapes = React.useMemo(() => folderPictureShapes({ icon, colour }, paint, { filled, size }), [icon, colour, paint, filled, size]);
  const height = Math.round((size * FOLDER_PICTURE.height) / FOLDER_PICTURE.width);
  return (
    <View style={{ width: size, height }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Svg width={size} height={height} viewBox={`0 0 ${FOLDER_PICTURE.width} ${FOLDER_PICTURE.height}`}>
        {shapes.map((s) => (
          <Path key={s.key} d={s.d} fill={s.fill} stroke={s.stroke} strokeWidth={s.strokeWidth} strokeLinecap="round" strokeLinejoin="round" transform={s.transform} />
        ))}
      </Svg>
    </View>
  );
});

/** One folder picture on its own, for the picker's buttons. */
export const FolderGlyph = React.memo(function FolderGlyph({ icon, size = 20, color }: { icon: FolderIcon; size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={FOLDER_GLYPHS[icon]} fill="none" stroke={color} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
});
