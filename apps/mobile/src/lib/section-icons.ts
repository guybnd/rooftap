// HOUP-74: id -> lucide-react-native icon map, mirroring the icon choices in
// packages/core/src/sections.ts. Keyed by the section's platform-neutral
// `iconId` (not the section id) so this map also covers NavItem icons, which
// have no section id of their own.
import {
  BookOpen,
  Bot,
  Lightbulb,
  Wrench,
  CalendarDays,
  CalendarSync,
  ChefHat,
  Utensils,
  ClipboardCheck,
  ClipboardList,
  FolderOpen,
  Hammer,
  Home,
  LayoutDashboard,
  LayoutGrid,
  LayoutTemplate,
  ListChecks,
  ListPlus,
  ListTodo,
  Map,
  PlusCircle,
  ShoppingBag,
  WalletCards,
  Gift,
  ShoppingCart,
  Trash2,
  Sparkles,
  UserCog,
  Wallet,
  type LucideIcon,
  Shield,
} from 'lucide-react-native';
import { getSection, profileSection } from '@homeup/core';
import { setRowMenuSectionGlyph } from '@homeup/ui';
import { RooftapGlyph } from '@/components/brand/rooftap-mark';

// HOUP-142: filled out to match apps/web/src/lib/section-icons.ts's full
// 19-iconId set — this map previously only covered section-level icons, so
// every NavItem row (never rendered until HOUP-142) had no icon to resolve.
export const sectionIcons: Record<string, LucideIcon> = {
  shield: Shield,
  'layout-grid': LayoutGrid,
  'calendar-days': CalendarDays,
  home: Home,
  'list-checks': ListChecks,
  wallet: Wallet,
  'layout-dashboard': LayoutDashboard,
  'shopping-cart': ShoppingCart,
  'shopping-bag': ShoppingBag,
  'wallet-cards': WalletCards,
  gift: Gift,
  'trash-2': Trash2,
  sparkles: Sparkles,
  // The Assistant's section glyph: Rooftap's own mark, not a lucide icon.
  rooftap: RooftapGlyph as unknown as LucideIcon,
  'list-todo': ListTodo,
  'chef-hat': ChefHat,
  utensils: Utensils,
  'folder-open': FolderOpen,
  'user-cog': UserCog,
  'plus-circle': PlusCircle,
  'list-plus': ListPlus,
  map: Map,
  'clipboard-list': ClipboardList,
  'clipboard-check': ClipboardCheck,
  hammer: Hammer,
  'book-open': BookOpen,
  'layout-template': LayoutTemplate,
  // Integration modules (Settings > Modules only; they have no section).
  'calendar-sync': CalendarSync,
  bot: Bot,
  lightbulb: Lightbulb,
  wrench: Wrench,
};

/** A section's own glyph (its sections.ts iconId), for leading tiles. */
export function sectionIconFor(sectionId: string): LucideIcon {
  const section = getSection(sectionId) ?? (sectionId === profileSection.id ? profileSection : undefined);
  return (section && sectionIcons[section.iconId]) ?? LayoutGrid;
}

// The hold menu's header tile draws the row's section glyph (packages/ui can't import the app's icon map).
setRowMenuSectionGlyph(sectionIconFor);
