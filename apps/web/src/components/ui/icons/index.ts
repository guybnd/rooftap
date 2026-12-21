// HOUP-988: every web icon. Import from "@/components/ui/icons". Lucide line
// icons keep their lucide names; Phosphor Duotone glyphs are named Ph<Name> and live in
// ./phosphor (imported on their own, so the line icons never load phosphor).
import type { LucideIcon, LucideProps } from "lucide-react";

export * from "./lucide";
export { defineIcon } from "./define-icon";

/** Props every line icon takes (size, color, strokeWidth, className, style). */
export type IconProps = LucideProps;
/** A line icon component, for props and maps that take any icon. */
export type IconComponent = LucideIcon;
