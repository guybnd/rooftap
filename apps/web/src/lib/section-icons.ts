import {
  Bot,
  Lightbulb,
  Wrench,
  CalendarSync,
  LayoutDashboard,
  LayoutGrid,
  Map,
  PlusCircle,
  ListPlus,
  CalendarDays,
  ClipboardList,
  ClipboardCheck,
  Home,
  Hammer,
  ListChecks,
  Wallet,
  ShoppingCart,
  ShoppingBag,
  WalletCards,
  Gift,
  Sparkles,
  BookOpen,
  FolderOpen,
  UserCog,
  ListTodo,
  LayoutTemplate,
  ChefHat,
  Trash2,
  Utensils,
  Shield,
  Contact,
  House,
  Car,
  HeartPulse,
} from "@/components/ui/icons";
import {
  PhBookOpen,
  PhCalendarCheck,
  PhCalendarDots,
  PhCards,
  PhCheckSquare,
  PhChefHat,
  PhClipboardText,
  PhFolderOpen,
  PhForkKnife,
  PhGift,
  PhHammer,
  PhHouse,
  PhLayout,
  PhLightbulb,
  PhListChecks,
  PhListPlus,
  PhMapTrifold,
  PhPlusCircle,
  PhRobot,
  PhShieldCheck,
  PhShoppingBag,
  PhShoppingCart,
  PhSparkle,
  PhSquaresFour,
  PhTrash,
  PhUserGear,
  PhWallet,
  PhWrench,
} from "@/components/ui/icons/phosphor";
import { createElement, Fragment } from "react";
import { getSection, profileSection } from "@homeup/core";
import { cn } from "@/lib/utils";
import { RooftapGlyph } from "@/components/brand/rooftap-mark";

export type IconComponent = React.ComponentType<{ className?: string }>;

// HOUP-74: iconId -> lucide-react component, mirroring the icon choices in
// packages/core/src/sections.ts. Keyed by the section/NavItem's
// platform-neutral `iconId`, covering all 19 iconIds used across sections
// and their nav items.
const LUCIDE: Record<string, IconComponent> = {
  "heart-pulse": HeartPulse,
  car: Car,
  house: House,
  contact: Contact,
  shield: Shield,
  "layout-grid": LayoutGrid,
  "calendar-days": CalendarDays,
  home: Home,
  "list-checks": ListChecks,
  wallet: Wallet,
  "layout-dashboard": LayoutDashboard,
  "shopping-cart": ShoppingCart,
  "shopping-bag": ShoppingBag,
  "wallet-cards": WalletCards,
  gift: Gift,
  "trash-2": Trash2,
  sparkles: Sparkles,
  // The Assistant's section glyph: Rooftap's own mark, not a lucide icon.
  rooftap: RooftapGlyph,
  "list-todo": ListTodo,
  "chef-hat": ChefHat,
  utensils: Utensils,
  "folder-open": FolderOpen,
  "user-cog": UserCog,
  "plus-circle": PlusCircle,
  "list-plus": ListPlus,
  map: Map,
  "clipboard-list": ClipboardList,
  "clipboard-check": ClipboardCheck,
  hammer: Hammer,
  "book-open": BookOpen,
  "layout-template": LayoutTemplate,
  // Integration modules (Settings > Modules only; they have no section).
  "calendar-sync": CalendarSync,
  bot: Bot,
  lightbulb: Lightbulb,
  wrench: Wrench,
};

/**
 * Pop (Hearth 10.5) letters section glyphs in Phosphor Duotone (Guy's pick,
 * Dec 5 2026). Both glyphs render and globals.css shows the one the theme
 * wears (`.pop-glyph` / `.lucide-glyph`), so the icons work in server and
 * client trees alike with no theme hook.
 */
const PHOSPHOR: Record<string, React.ComponentType<{ className?: string; weight?: "duotone" }>> = {
  "shield": PhShieldCheck,
  "layout-grid": PhSquaresFour,
  "calendar-days": PhCalendarDots,
  "home": PhHouse,
  "list-checks": PhListChecks,
  "wallet": PhWallet,
  "layout-dashboard": PhSquaresFour,
  "shopping-cart": PhShoppingCart,
  "shopping-bag": PhShoppingBag,
  "wallet-cards": PhCards,
  "gift": PhGift,
  "trash-2": PhTrash,
  "sparkles": PhSparkle,
  "list-todo": PhCheckSquare,
  "chef-hat": PhChefHat,
  "utensils": PhForkKnife,
  "folder-open": PhFolderOpen,
  "user-cog": PhUserGear,
  "plus-circle": PhPlusCircle,
  "list-plus": PhListPlus,
  "map": PhMapTrifold,
  "clipboard-list": PhClipboardText,
  "clipboard-check": PhListChecks,
  "hammer": PhHammer,
  "book-open": PhBookOpen,
  "layout-template": PhLayout,
  "calendar-sync": PhCalendarCheck,
  "bot": PhRobot,
  "lightbulb": PhLightbulb,
  "wrench": PhWrench,
};

function themedGlyph(Lucide: IconComponent, Phosphor: React.ComponentType<{ className?: string; weight?: "duotone" }>): IconComponent {
  function SectionGlyph({ className }: { className?: string }) {
    return createElement(
      Fragment,
      null,
      createElement(Lucide, { className: cn(className, "lucide-glyph") }),
      createElement(Phosphor, { className: cn(className, "pop-glyph"), weight: "duotone" })
    );
  }
  return SectionGlyph;
}

// HOUP-74: iconId -> icon component, mirroring the icon choices in
// packages/core/src/sections.ts (lucide, or Phosphor Duotone under Pop).
export const sectionIcons: Record<string, IconComponent> = Object.fromEntries(
  Object.entries(LUCIDE).map(([id, Icon]) => [id, PHOSPHOR[id] ? themedGlyph(Icon, PHOSPHOR[id]) : Icon])
);

/** A section's own glyph (its sections.ts iconId), for leading tiles. */
export function sectionIconFor(sectionId: string): IconComponent {
  const section = getSection(sectionId) ?? (sectionId === profileSection.id ? profileSection : undefined);
  return (section && sectionIcons[section.iconId]) ?? LayoutGrid;
}
