"use client";

// Pop keyword pictures (core pop-keywords.ts): the Phosphor Duotone icon a
// row title calls for. CSS shows it under Pop only (.pop-glyph); it renders
// nothing when this device turned keyword pictures off.
import {
  BankIcon, BarbellIcon, BatteryFullIcon, BedIcon, BooksIcon, CakeIcon, CarIcon, CoffeeIcon,
  ConfettiIcon, HeadphonesIcon, KeyIcon, PawPrintIcon, PlantIcon, ScissorsIcon, ShieldCheckIcon,
  StudentIcon, ToothIcon, TrashIcon, type Icon,
  SpotifyLogoIcon, GooglePlayLogoIcon, NewspaperIcon, CloudIcon, TelevisionIcon, MusicNotesIcon, WifiHighIcon, PhoneIcon, LightningIcon, FlameIcon, DropIcon, GasPumpIcon, TrainIcon, AirplaneIcon, FilmSlateIcon, PillIcon, BabyIcon, EggIcon, CowIcon, CheeseIcon, BreadIcon, CarrotIcon, OrangeIcon, AvocadoIcon, PepperIcon, FishIcon, ShrimpIcon, GrainsIcon, CookieIcon, WineIcon, BeerBottleIcon, ToiletPaperIcon, SprayBottleIcon, DogIcon, CatIcon,
} from "@phosphor-icons/react";
import { popKeywordIcon, usePopKeywords, type PopKeywordIcon } from "@homeup/core";
import { cn } from "@/lib/utils";

const ICONS: Record<PopKeywordIcon, Icon> = {
  Bank: BankIcon, Barbell: BarbellIcon, BatteryFull: BatteryFullIcon, Bed: BedIcon, Books: BooksIcon,
  Cake: CakeIcon, Car: CarIcon, Coffee: CoffeeIcon, Confetti: ConfettiIcon, Headphones: HeadphonesIcon,
  Key: KeyIcon, PawPrint: PawPrintIcon, Plant: PlantIcon, Scissors: ScissorsIcon,
  ShieldCheck: ShieldCheckIcon, Student: StudentIcon, Tooth: ToothIcon, Trash: TrashIcon,
  SpotifyLogo: SpotifyLogoIcon, GooglePlayLogo: GooglePlayLogoIcon, Newspaper: NewspaperIcon, Cloud: CloudIcon, Television: TelevisionIcon, MusicNotes: MusicNotesIcon, WifiHigh: WifiHighIcon, Phone: PhoneIcon, Lightning: LightningIcon, Flame: FlameIcon, Drop: DropIcon, GasPump: GasPumpIcon, Train: TrainIcon, Airplane: AirplaneIcon, FilmSlate: FilmSlateIcon, Pill: PillIcon, Baby: BabyIcon, Egg: EggIcon, Cow: CowIcon, Cheese: CheeseIcon, Bread: BreadIcon, Carrot: CarrotIcon, Orange: OrangeIcon, Avocado: AvocadoIcon, Pepper: PepperIcon, Fish: FishIcon, Shrimp: ShrimpIcon, Grains: GrainsIcon, Cookie: CookieIcon, Wine: WineIcon, BeerBottle: BeerBottleIcon, ToiletPaper: ToiletPaperIcon, SprayBottle: SprayBottleIcon, Dog: DogIcon, Cat: CatIcon,
};

/** The keyword icon inside a leading tile, standing in for the section glyph. */
export function KeywordGlyph({ icon, className }: { icon: PopKeywordIcon; className?: string }) {
  const on = usePopKeywords();
  if (!on) return null;
  const Glyph = ICONS[icon];
  return <Glyph aria-hidden weight="duotone" className={cn("pop-glyph kw-glyph", className)} />;
}

/** One small keyword icon after a title, for rows with no leading tile. */
export function KeywordMark({ text, className }: { text: string | null | undefined; className?: string }) {
  const on = usePopKeywords();
  const icon = on ? popKeywordIcon(text) : null;
  if (!icon) return null;
  const Glyph = ICONS[icon];
  return <Glyph aria-hidden weight="duotone" className={cn("pop-glyph kw-mark size-[17px] shrink-0", className)} />;
}
