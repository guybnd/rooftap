// The one image the app draws from a link or a file (HOUP-980).
//
// React Native's own Image keeps no shared memory or disk cache, so an avatar
// in every task row was fetched and decoded again each time a row mounted, at
// the photo's full size. CachedImage draws with expo-image: one memory and
// disk cache for the whole app, decoded at the size it is drawn, and reused
// in recycled list rows (`recyclingKey`). It takes the same style and
// className as the image it replaces, and covers its box by default, as
// React Native's Image did. The guard apps/web/src/lib/rn-image.test.ts fails
// an Image imported from 'react-native'.
import * as React from 'react';
import { Image, type ImageContentFit, type ImageStyle } from 'expo-image';
import { cssInterop } from 'nativewind';
import type { StyleProp } from 'react-native';

// className reaches the image's style, as it does on React Native's Image.
cssInterop(Image, { className: 'style' });

export interface CachedImageProps {
  /** A link or a file path. */
  uri: string;
  style?: StyleProp<ImageStyle>;
  className?: string;
  /** How the picture fills its box (React Native's resizeMode). Default 'cover'. */
  contentFit?: ImageContentFit;
  /** For an image in a recycled list row: what the row shows, so a reused row never flashes the old picture. */
  recyclingKey?: string | null;
  accessibilityLabel?: string;
}

export const CachedImage = React.memo(function CachedImage({ uri, style, className, contentFit = 'cover', recyclingKey, accessibilityLabel }: CachedImageProps) {
  return (
    <Image
      source={uri}
      style={style}
      className={className}
      contentFit={contentFit}
      cachePolicy="memory-disk"
      recyclingKey={recyclingKey ?? uri}
      accessibilityLabel={accessibilityLabel}
    />
  );
});
