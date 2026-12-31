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
  type IconComponent,
  Shield,
  Contact,
  House,
  Car,
  HeartPulse,
} from '@homeup/ui/src/icons';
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
  PhTooth,
  PhEye,
  PhStethoscope,
  PhSyringe,
  PhTestTube,
  PhSpotifyLogo,
  PhGooglePlayLogo,
  PhNewspaper,
  PhCloud,
  PhTelevision,
  PhMusicNotes,
  PhWifiHigh,
  PhPhone,
  PhLightning,
  PhFlame,
  PhDrop,
  PhGasPump,
  PhTrain,
  PhAirplane,
  PhFilmSlate,
  PhPill,
  PhBaby,
  PhEgg,
  PhCow,
  PhCheese,
  PhBread,
  PhCarrot,
  PhOrange,
  PhAvocado,
  PhPepper,
  PhFish,
  PhShrimp,
  PhGrains,
  PhCookie,
  PhWine,
  PhBeerBottle,
  PhToiletPaper,
  PhSprayBottle,
  PhDog,
  PhCat,
  PhPawPrint,
  PhPlant,
  PhBed,
  PhBooks,
  PhBatteryFull,
  PhHeadphones,
  PhBank,
  PhCoffee,
  PhCake,
  PhKey,
  PhBarbell,
  PhStudent,
  PhConfetti,
  PhCar,
  PhScissors,
} from '@homeup/ui/src/icons/phosphor';
import { createElement, type ComponentProps } from 'react';
import { getSection, profileSection, type PopKeywordIcon } from '@homeup/core';
import { setPopKeywordGlyph, setRowMenuSectionGlyph, useThemeMaterial, type LeadingTileIcon } from '@homeup/ui';
import { RooftapGlyph } from '@/components/brand/rooftap-mark';

// HOUP-142: filled out to match apps/web/src/lib/section-icons.ts's full
// 19-iconId set — this map previously only covered section-level icons, so
// every NavItem row (never rendered until HOUP-142) had no icon to resolve.
const LUCIDE: Record<string, IconComponent> = {
  'heart-pulse': HeartPulse,
  car: Car,
  house: House,
  contact: Contact,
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
  rooftap: RooftapGlyph as unknown as IconComponent,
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

// Pop wears Phosphor Duotone section glyphs (BUILD-SPEC: icons B); other themes keep lucide.
type PhosphorIcon = typeof PhHouse;
const PHOSPHOR: Record<string, PhosphorIcon> = {
  'shield': PhShieldCheck,
  'layout-grid': PhSquaresFour,
  'calendar-days': PhCalendarDots,
  'home': PhHouse,
  'list-checks': PhListChecks,
  'wallet': PhWallet,
  'layout-dashboard': PhSquaresFour,
  'shopping-cart': PhShoppingCart,
  'shopping-bag': PhShoppingBag,
  'wallet-cards': PhCards,
  'gift': PhGift,
  'trash-2': PhTrash,
  'sparkles': PhSparkle,
  'list-todo': PhCheckSquare,
  'chef-hat': PhChefHat,
  'utensils': PhForkKnife,
  'folder-open': PhFolderOpen,
  'user-cog': PhUserGear,
  'plus-circle': PhPlusCircle,
  'list-plus': PhListPlus,
  'map': PhMapTrifold,
  'clipboard-list': PhClipboardText,
  'clipboard-check': PhListChecks,
  'hammer': PhHammer,
  'book-open': PhBookOpen,
  'layout-template': PhLayout,
  'calendar-sync': PhCalendarCheck,
  'bot': PhRobot,
  'lightbulb': PhLightbulb,
  'wrench': PhWrench,
};

function themedGlyph(Lucide: IconComponent, Phosphor: PhosphorIcon): IconComponent {
  function SectionGlyph(props: ComponentProps<IconComponent>) {
    const { pop } = useThemeMaterial();
    if (!pop) return createElement(Lucide, props);
    const { strokeWidth: _strokeWidth, absoluteStrokeWidth: _abs, ...rest } = props as ComponentProps<IconComponent> & { absoluteStrokeWidth?: boolean };
    return createElement(Phosphor as never, { ...rest, weight: 'duotone' });
  }
  return SectionGlyph as unknown as IconComponent;
}

export const sectionIcons: Record<string, IconComponent> = Object.fromEntries(
  Object.entries(LUCIDE).map(([id, Icon]) => [id, PHOSPHOR[id] ? themedGlyph(Icon, PHOSPHOR[id]) : Icon]),
);

/** A section's own glyph (its sections.ts iconId), for leading tiles. */
export function sectionIconFor(sectionId: string): IconComponent {
  const section = getSection(sectionId) ?? (sectionId === profileSection.id ? profileSection : undefined);
  return (section && sectionIcons[section.iconId]) ?? LayoutGrid;
}

// The hold menu's header tile draws the row's section glyph (packages/ui can't import the app's icon map).
setRowMenuSectionGlyph(sectionIconFor);

// Pop keyword pictures (core pop-keywords.ts), drawn in Phosphor Duotone.
const KEYWORD_ICONS: Record<PopKeywordIcon, PhosphorIcon> = {
  Tooth: PhTooth,
  Eye: PhEye,
  Stethoscope: PhStethoscope,
  Syringe: PhSyringe,
  TestTube: PhTestTube,
  PawPrint: PhPawPrint,
  Trash: PhTrash,
  Plant: PhPlant,
  Bed: PhBed,
  Books: PhBooks,
  BatteryFull: PhBatteryFull,
  Headphones: PhHeadphones,
  Bank: PhBank,
  Coffee: PhCoffee,
  Cake: PhCake,
  Key: PhKey,
  Barbell: PhBarbell,
  Student: PhStudent,
  ShieldCheck: PhShieldCheck,
  Confetti: PhConfetti,
  Car: PhCar,
  Scissors: PhScissors,
  SpotifyLogo: PhSpotifyLogo,
  GooglePlayLogo: PhGooglePlayLogo,
  Newspaper: PhNewspaper,
  Cloud: PhCloud,
  Television: PhTelevision,
  MusicNotes: PhMusicNotes,
  WifiHigh: PhWifiHigh,
  Phone: PhPhone,
  Lightning: PhLightning,
  Flame: PhFlame,
  Drop: PhDrop,
  GasPump: PhGasPump,
  Train: PhTrain,
  Airplane: PhAirplane,
  FilmSlate: PhFilmSlate,
  Pill: PhPill,
  Baby: PhBaby,
  Egg: PhEgg,
  Cow: PhCow,
  Cheese: PhCheese,
  Bread: PhBread,
  Carrot: PhCarrot,
  Orange: PhOrange,
  Avocado: PhAvocado,
  Pepper: PhPepper,
  Fish: PhFish,
  Shrimp: PhShrimp,
  Grains: PhGrains,
  Cookie: PhCookie,
  Wine: PhWine,
  BeerBottle: PhBeerBottle,
  ToiletPaper: PhToiletPaper,
  SprayBottle: PhSprayBottle,
  Dog: PhDog,
  Cat: PhCat,
};
// (lucide's Map icon shadows the Map global here, so a plain record.)
const keywordGlyphs: Partial<Record<PopKeywordIcon, LeadingTileIcon>> = {};
setPopKeywordGlyph((icon) => {
  let glyph = keywordGlyphs[icon];
  if (!glyph) {
    const Phosphor = KEYWORD_ICONS[icon];
    const KeywordGlyph: LeadingTileIcon = ({ size, color }) => createElement(Phosphor, { size, color, weight: 'duotone' });
    glyph = KeywordGlyph;
    keywordGlyphs[icon] = glyph;
  }
  return glyph;
});
