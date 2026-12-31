"use client";

// Pop keyword pictures (core pop-keywords.ts): the Phosphor Duotone icon a
// row title calls for. CSS shows it under Pop only (.pop-glyph); it renders
// nothing when this device turned keyword pictures off.
import {
  PhBank,
  PhBarbell,
  PhBatteryFull,
  PhBed,
  PhBooks,
  PhCake,
  PhCar,
  PhCoffee,
  PhConfetti,
  PhHeadphones,
  PhKey,
  PhPawPrint,
  PhPlant,
  PhScissors,
  PhShieldCheck,
  PhStudent,
  PhTooth,
  PhEye,
  PhStethoscope,
  PhSyringe,
  PhTestTube,
  PhTrash,
  type PhIcon,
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
} from "@/components/ui/icons/phosphor";
import { popKeywordIcon, usePopKeywords, type PopKeywordIcon } from "@homeup/core";
import { cn } from "@/lib/utils";

const ICONS: Record<PopKeywordIcon, PhIcon> = {
  Bank: PhBank, Barbell: PhBarbell, BatteryFull: PhBatteryFull, Bed: PhBed, Books: PhBooks,
  Cake: PhCake, Car: PhCar, Coffee: PhCoffee, Confetti: PhConfetti, Headphones: PhHeadphones,
  Key: PhKey, PawPrint: PhPawPrint, Plant: PhPlant, Scissors: PhScissors,
  ShieldCheck: PhShieldCheck, Student: PhStudent, Tooth: PhTooth, Eye: PhEye, Stethoscope: PhStethoscope, Syringe: PhSyringe, TestTube: PhTestTube, Trash: PhTrash,
  SpotifyLogo: PhSpotifyLogo, GooglePlayLogo: PhGooglePlayLogo, Newspaper: PhNewspaper, Cloud: PhCloud, Television: PhTelevision, MusicNotes: PhMusicNotes, WifiHigh: PhWifiHigh, Phone: PhPhone, Lightning: PhLightning, Flame: PhFlame, Drop: PhDrop, GasPump: PhGasPump, Train: PhTrain, Airplane: PhAirplane, FilmSlate: PhFilmSlate, Pill: PhPill, Baby: PhBaby, Egg: PhEgg, Cow: PhCow, Cheese: PhCheese, Bread: PhBread, Carrot: PhCarrot, Orange: PhOrange, Avocado: PhAvocado, Pepper: PhPepper, Fish: PhFish, Shrimp: PhShrimp, Grains: PhGrains, Cookie: PhCookie, Wine: PhWine, BeerBottle: PhBeerBottle, ToiletPaper: PhToiletPaper, SprayBottle: PhSprayBottle, Dog: PhDog, Cat: PhCat,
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
