// HOUP-988: every phone icon. Import from '@homeup/ui/src/icons' (inside
// packages/ui, from this folder). Lucide line icons keep their lucide names;
// Phosphor Duotone glyphs are named Ph<Name> and live in
// ./phosphor (imported on their own, so the line icons never load phosphor).
import type { LucideIcon, LucideProps } from 'lucide-react-native';

export * from './lucide';
export { defineIcon, ICON_CLASSNAME_MAPPING } from './define-icon';

/** Props every line icon takes (size, color, strokeWidth, className, style). */
export type IconProps = LucideProps;
/** A line icon component, for props and maps that take any icon. */
export type IconComponent = LucideIcon;
