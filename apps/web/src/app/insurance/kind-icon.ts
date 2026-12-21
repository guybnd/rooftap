// Insurance: the lucide glyph for each policy kind (core INSURANCE_KIND_META
// names it). Native twin: apps/mobile/src/features/insurance/kind-icon.ts.
import {
  Building2,
  Car,
  HeartPulse,
  House,
  KeyRound,
  PawPrint,
  Plane,
  Shield,
  Sofa,
  UserRound,
  type IconComponent,
} from "@/components/ui/icons";
import { INSURANCE_KIND_META, type InsuranceIcon, type InsuranceKind } from '@homeup/core';

const GLYPH: Record<InsuranceIcon, IconComponent> = {
  home: House,
  sofa: Sofa,
  key: KeyRound,
  building: Building2,
  car: Car,
  heart: HeartPulse,
  user: UserRound,
  shield: Shield,
  paw: PawPrint,
  plane: Plane,
};

export const KIND_ICON = Object.fromEntries(
  Object.entries(INSURANCE_KIND_META).map(([kind, meta]) => [kind, GLYPH[meta.icon]]),
) as Record<InsuranceKind, IconComponent>;
