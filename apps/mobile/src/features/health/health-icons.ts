// The picture of each kind of check. Web twin: apps/web/src/components/health/health-icons.ts.
import { createElement, type ComponentType } from 'react';
import { Eye, HeartPulse, Stethoscope, TestTube } from '@homeup/ui/src/icons';
import { PhTooth } from '@homeup/ui/src/icons/phosphor';
import type { HealthKind } from '@homeup/core';

type HealthIcon = ComponentType<{ size?: number; color?: string; className?: string }>;

const Tooth: HealthIcon = (props) => createElement(PhTooth, { ...props, weight: 'bold' });

export const HEALTH_ICONS: Record<HealthKind, HealthIcon> = { checkup: Stethoscope, dentist: Tooth, eyes: Eye, blood: TestTube, other: HeartPulse };
