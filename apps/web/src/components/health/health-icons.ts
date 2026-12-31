// The picture of each kind of check and of workout. Phone twin: apps/mobile/src/features/health/health-icons.ts.
import { createElement, type ComponentType, type CSSProperties } from 'react';
import { Bike, Dumbbell, Eye, Footprints, HeartPulse, Moon, Stethoscope, TestTube, Waves } from '@/components/ui/icons';
import { PhTooth } from '@/components/ui/icons/phosphor';
import type { HealthKind, WorkoutKind } from '@homeup/core';

type HealthIcon = ComponentType<{ className?: string; style?: CSSProperties; strokeWidth?: number }>;

function Tooth({ className }: { className?: string }) {
  return createElement(PhTooth, { className, weight: 'bold' });
}

export const HEALTH_ICONS: Record<HealthKind, HealthIcon> = { checkup: Stethoscope, dentist: Tooth, eyes: Eye, blood: TestTube, other: HeartPulse };

export const WORKOUT_ICONS: Record<WorkoutKind, HealthIcon> = { run: Footprints, gym: Dumbbell, swim: Waves, walk: Footprints, ride: Bike, other: HeartPulse };
export const STAT_ICONS: Record<'steps' | 'sleep', HealthIcon> = { steps: Footprints, sleep: Moon };
