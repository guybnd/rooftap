import { PixelRatio } from 'react-native';

/** Android draws an uneven box's line as an outline (ink-line.ts). */
export const OUTLINE_PIXELS_PER_DP: number | null = PixelRatio.get();
