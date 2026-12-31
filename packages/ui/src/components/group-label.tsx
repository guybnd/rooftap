// A list's group label ("Overdue", "Files 3", "People"): small capitals with
// an optional count. Under Pop it sits on one solid marker stroke in the
// page's label colour, like the web's group labels (Guy's pick, Dec 7);
// other themes keep the plain muted small capitals.
// Web twin: apps/web/src/components/ui/group-label.tsx.
import * as React from 'react';
import { View, type ViewProps } from 'react-native';
import { GROUP_LABEL_TONES, popPick, type GroupLabelTone } from '@homeup/core';
import { cn } from '../lib/cn';
import { useThemeMaterial } from '../theme/theme-provider';
import { usePopPage } from '../theme/sketch';
import { PopMarker } from './pop-marker';
import { Text } from './text';

export interface GroupLabelProps extends ViewProps {
  children: React.ReactNode;
  /** Shown after the label in lighter figures. */
  count?: number | string | null;
  /** Extra classes for the label text (a status tone, say). */
  textClassName?: string;
  /** How urgent its list is, as the stroke's colour under Pop. */
  tone?: GroupLabelTone;
}

export function GroupLabel({ children, count, textClassName, tone, className, ...props }: GroupLabelProps) {
  const material = useThemeMaterial();
  const page = usePopPage();
  const pop = material.pop;
  const ink = pop && page.look.dark ? { color: tone ? page.look.text : page.look.ink } : undefined;
  return (
    <View
      accessibilityRole="header"
      className={cn('flex-row items-baseline gap-2', pop && '-ml-1.5 self-start px-2.5 py-1', className)}
      {...props}
    >
      {pop && <PopMarker color={tone ? [popPick(page.look, GROUP_LABEL_TONES[tone])] : page.look.dark ? page.accent : page.tints.markLabel} seed={21} solid inset={{ top: -1, bottom: -1, left: -3, right: -3 }} />}
      <Text className={cn('text-micro-label uppercase', pop ? 'text-foreground' : 'text-muted-foreground', textClassName)} style={ink}>
        {children}
      </Text>
      {count != null && count !== '' && (
        <Text className={cn('text-caption', pop ? 'text-foreground/70' : 'text-muted-foreground/60')} style={[{ fontVariant: ['tabular-nums'] }, ink]}>
          {count}
        </Text>
      )}
    </View>
  );
}
