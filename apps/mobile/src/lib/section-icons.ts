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
  Contact,
  House,
  Car,
} from 'lucide-react-native';
import { createElement, type ComponentProps } from 'react';
import { cssInterop } from 'nativewind';
import { BookOpenIcon as PhBookOpen } from 'phosphor-react-native/src/icons/BookOpen';
import { CalendarCheckIcon as PhCalendarCheck } from 'phosphor-react-native/src/icons/CalendarCheck';
import { CalendarDotsIcon as PhCalendarDots } from 'phosphor-react-native/src/icons/CalendarDots';
import { CardsIcon as PhCards } from 'phosphor-react-native/src/icons/Cards';
import { CheckSquareIcon as PhCheckSquare } from 'phosphor-react-native/src/icons/CheckSquare';
import { ChefHatIcon as PhChefHat } from 'phosphor-react-native/src/icons/ChefHat';
import { ClipboardTextIcon as PhClipboardText } from 'phosphor-react-native/src/icons/ClipboardText';
import { FolderOpenIcon as PhFolderOpen } from 'phosphor-react-native/src/icons/FolderOpen';
import { ForkKnifeIcon as PhForkKnife } from 'phosphor-react-native/src/icons/ForkKnife';
import { GiftIcon as PhGift } from 'phosphor-react-native/src/icons/Gift';
import { HammerIcon as PhHammer } from 'phosphor-react-native/src/icons/Hammer';
import { HouseIcon as PhHouse } from 'phosphor-react-native/src/icons/House';
import { LayoutIcon as PhLayout } from 'phosphor-react-native/src/icons/Layout';
import { LightbulbIcon as PhLightbulb } from 'phosphor-react-native/src/icons/Lightbulb';
import { ListChecksIcon as PhListChecks } from 'phosphor-react-native/src/icons/ListChecks';
import { ListPlusIcon as PhListPlus } from 'phosphor-react-native/src/icons/ListPlus';
import { MapTrifoldIcon as PhMapTrifold } from 'phosphor-react-native/src/icons/MapTrifold';
import { PlusCircleIcon as PhPlusCircle } from 'phosphor-react-native/src/icons/PlusCircle';
import { RobotIcon as PhRobot } from 'phosphor-react-native/src/icons/Robot';
import { ShieldCheckIcon as PhShieldCheck } from 'phosphor-react-native/src/icons/ShieldCheck';
import { ShoppingBagIcon as PhShoppingBag } from 'phosphor-react-native/src/icons/ShoppingBag';
import { ShoppingCartIcon as PhShoppingCart } from 'phosphor-react-native/src/icons/ShoppingCart';
import { SparkleIcon as PhSparkle } from 'phosphor-react-native/src/icons/Sparkle';
import { SquaresFourIcon as PhSquaresFour } from 'phosphor-react-native/src/icons/SquaresFour';
import { TrashIcon as PhTrash } from 'phosphor-react-native/src/icons/Trash';
import { UserGearIcon as PhUserGear } from 'phosphor-react-native/src/icons/UserGear';
import { WalletIcon as PhWallet } from 'phosphor-react-native/src/icons/Wallet';
import { WrenchIcon as PhWrench } from 'phosphor-react-native/src/icons/Wrench';
import { ToothIcon as PhTooth } from 'phosphor-react-native/src/icons/Tooth';
import { SpotifyLogoIcon as PhSpotifyLogo } from 'phosphor-react-native/src/icons/SpotifyLogo';
import { GooglePlayLogoIcon as PhGooglePlayLogo } from 'phosphor-react-native/src/icons/GooglePlayLogo';
import { NewspaperIcon as PhNewspaper } from 'phosphor-react-native/src/icons/Newspaper';
import { CloudIcon as PhCloud } from 'phosphor-react-native/src/icons/Cloud';
import { TelevisionIcon as PhTelevision } from 'phosphor-react-native/src/icons/Television';
import { MusicNotesIcon as PhMusicNotes } from 'phosphor-react-native/src/icons/MusicNotes';
import { WifiHighIcon as PhWifiHigh } from 'phosphor-react-native/src/icons/WifiHigh';
import { PhoneIcon as PhPhone } from 'phosphor-react-native/src/icons/Phone';
import { LightningIcon as PhLightning } from 'phosphor-react-native/src/icons/Lightning';
import { FlameIcon as PhFlame } from 'phosphor-react-native/src/icons/Flame';
import { DropIcon as PhDrop } from 'phosphor-react-native/src/icons/Drop';
import { GasPumpIcon as PhGasPump } from 'phosphor-react-native/src/icons/GasPump';
import { TrainIcon as PhTrain } from 'phosphor-react-native/src/icons/Train';
import { AirplaneIcon as PhAirplane } from 'phosphor-react-native/src/icons/Airplane';
import { FilmSlateIcon as PhFilmSlate } from 'phosphor-react-native/src/icons/FilmSlate';
import { PillIcon as PhPill } from 'phosphor-react-native/src/icons/Pill';
import { BabyIcon as PhBaby } from 'phosphor-react-native/src/icons/Baby';
import { EggIcon as PhEgg } from 'phosphor-react-native/src/icons/Egg';
import { CowIcon as PhCow } from 'phosphor-react-native/src/icons/Cow';
import { CheeseIcon as PhCheese } from 'phosphor-react-native/src/icons/Cheese';
import { BreadIcon as PhBread } from 'phosphor-react-native/src/icons/Bread';
import { CarrotIcon as PhCarrot } from 'phosphor-react-native/src/icons/Carrot';
import { OrangeIcon as PhOrange } from 'phosphor-react-native/src/icons/Orange';
import { AvocadoIcon as PhAvocado } from 'phosphor-react-native/src/icons/Avocado';
import { PepperIcon as PhPepper } from 'phosphor-react-native/src/icons/Pepper';
import { FishIcon as PhFish } from 'phosphor-react-native/src/icons/Fish';
import { ShrimpIcon as PhShrimp } from 'phosphor-react-native/src/icons/Shrimp';
import { GrainsIcon as PhGrains } from 'phosphor-react-native/src/icons/Grains';
import { CookieIcon as PhCookie } from 'phosphor-react-native/src/icons/Cookie';
import { WineIcon as PhWine } from 'phosphor-react-native/src/icons/Wine';
import { BeerBottleIcon as PhBeerBottle } from 'phosphor-react-native/src/icons/BeerBottle';
import { ToiletPaperIcon as PhToiletPaper } from 'phosphor-react-native/src/icons/ToiletPaper';
import { SprayBottleIcon as PhSprayBottle } from 'phosphor-react-native/src/icons/SprayBottle';
import { DogIcon as PhDog } from 'phosphor-react-native/src/icons/Dog';
import { CatIcon as PhCat } from 'phosphor-react-native/src/icons/Cat';
import { PawPrintIcon as PhPawPrint } from 'phosphor-react-native/src/icons/PawPrint';
import { PlantIcon as PhPlant } from 'phosphor-react-native/src/icons/Plant';
import { BedIcon as PhBed } from 'phosphor-react-native/src/icons/Bed';
import { BooksIcon as PhBooks } from 'phosphor-react-native/src/icons/Books';
import { BatteryFullIcon as PhBatteryFull } from 'phosphor-react-native/src/icons/BatteryFull';
import { HeadphonesIcon as PhHeadphones } from 'phosphor-react-native/src/icons/Headphones';
import { BankIcon as PhBank } from 'phosphor-react-native/src/icons/Bank';
import { CoffeeIcon as PhCoffee } from 'phosphor-react-native/src/icons/Coffee';
import { CakeIcon as PhCake } from 'phosphor-react-native/src/icons/Cake';
import { KeyIcon as PhKey } from 'phosphor-react-native/src/icons/Key';
import { BarbellIcon as PhBarbell } from 'phosphor-react-native/src/icons/Barbell';
import { StudentIcon as PhStudent } from 'phosphor-react-native/src/icons/Student';
import { ConfettiIcon as PhConfetti } from 'phosphor-react-native/src/icons/Confetti';
import { CarIcon as PhCar } from 'phosphor-react-native/src/icons/Car';
import { ScissorsIcon as PhScissors } from 'phosphor-react-native/src/icons/Scissors';
import { getSection, profileSection, type PopKeywordIcon } from '@homeup/core';
import { setPopKeywordGlyph, setRowMenuSectionGlyph, useThemeMaterial, type LeadingTileIcon } from '@homeup/ui';
import { ICON_CLASSNAME_MAPPING } from './register-icon-interop';
import { RooftapGlyph } from '@/components/brand/rooftap-mark';

// HOUP-142: filled out to match apps/web/src/lib/section-icons.ts's full
// 19-iconId set — this map previously only covered section-level icons, so
// every NavItem row (never rendered until HOUP-142) had no icon to resolve.
const LUCIDE: Record<string, LucideIcon> = {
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
for (const Icon of new Set(Object.values(PHOSPHOR))) cssInterop(Icon as never, ICON_CLASSNAME_MAPPING);

function themedGlyph(Lucide: LucideIcon, Phosphor: PhosphorIcon): LucideIcon {
  function SectionGlyph(props: ComponentProps<LucideIcon>) {
    const { pop } = useThemeMaterial();
    if (!pop) return createElement(Lucide, props);
    const { strokeWidth: _strokeWidth, absoluteStrokeWidth: _abs, ...rest } = props as ComponentProps<LucideIcon> & { absoluteStrokeWidth?: boolean };
    return createElement(Phosphor as never, { ...rest, weight: 'duotone' });
  }
  return SectionGlyph as unknown as LucideIcon;
}

export const sectionIcons: Record<string, LucideIcon> = Object.fromEntries(
  Object.entries(LUCIDE).map(([id, Icon]) => [id, PHOSPHOR[id] ? themedGlyph(Icon, PHOSPHOR[id]) : Icon]),
);

/** A section's own glyph (its sections.ts iconId), for leading tiles. */
export function sectionIconFor(sectionId: string): LucideIcon {
  const section = getSection(sectionId) ?? (sectionId === profileSection.id ? profileSection : undefined);
  return (section && sectionIcons[section.iconId]) ?? LayoutGrid;
}

// The hold menu's header tile draws the row's section glyph (packages/ui can't import the app's icon map).
setRowMenuSectionGlyph(sectionIconFor);

// Pop keyword pictures (core pop-keywords.ts), drawn in Phosphor Duotone.
const KEYWORD_ICONS: Record<PopKeywordIcon, PhosphorIcon> = {
  Tooth: PhTooth,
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
