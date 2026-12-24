import * as React from 'react';
import type { PopLook } from '@homeup/core';
import { inkClassName } from './pop-ink-class';

/**
 * An icon on a bright Pop fill, recoloured as the words beside it: ink, or the soft ink for a muted one.
 * `off` is the pale label colour of a control that is off. An icon with no light text colour is left alone.
 * For icons a caller hands in; a component's own icon reads usePopBlockIconInk.
 */
export function inkIcon(child: React.ReactNode, look: PopLook, off: string | null = null): React.ReactNode {
  if (!React.isValidElement(child)) return child;
  const light = inkClassName((child.props as { className?: unknown }).className);
  if (!light) return child;
  return React.cloneElement(child as React.ReactElement<{ className?: string; color?: string }>, { className: light.className, color: off ?? (light.soft ? look.inkSoft : look.ink) });
}
