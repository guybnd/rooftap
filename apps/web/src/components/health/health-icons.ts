// The picture of each kind of check. Phone twin: apps/mobile/src/features/health/health-icons.ts.
import { createElement, type ComponentType } from 'react';
import { Eye, HeartPulse, Stethoscope, TestTube } from '@/components/ui/icons';
import { PhTooth } from '@/components/ui/icons/phosphor';
import type { HealthKind } from '@homeup/core';

type HealthIcon = ComponentType<{ className?: string }>;

function Tooth({ className }: { className?: string }) {
  return createElement(PhTooth, { className, weight: 'bold' });
}

export const HEALTH_ICONS: Record<HealthKind, HealthIcon> = { checkup: Stethoscope, dentist: Tooth, eyes: Eye, blood: TestTube, other: HeartPulse };
