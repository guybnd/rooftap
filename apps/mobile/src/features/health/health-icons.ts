// The picture of each kind of check and of workout. Web twin: apps/web/src/components/health/health-icons.ts.
import { createElement, type ComponentType } from 'react';
import { Bike, Dumbbell, Eye, Footprints, HeartPulse, Moon, Stethoscope, TestTube, Waves } from '@homeup/ui/src/icons';
import { PhTooth } from '@homeup/ui/src/icons/phosphor';
import type { HealthKind, WorkoutKind } from '@homeup/core';

type HealthIcon = ComponentType<{ size?: number; color?: string; className?: string }>;

const Tooth: HealthIcon = (props) => createElement(PhTooth, { ...props, weight: 'bold' });

export const HEALTH_ICONS: Record<HealthKind, HealthIcon> = { checkup: Stethoscope, dentist: Tooth, eyes: Eye, blood: TestTube, other: HeartPulse };

export const WORKOUT_ICONS: Record<WorkoutKind, HealthIcon> = { run: Footprints, gym: Dumbbell, swim: Waves, walk: Footprints, ride: Bike, other: HeartPulse };
export const STAT_ICONS: Record<'steps' | 'sleep', HealthIcon> = { steps: Footprints, sleep: Moon };
