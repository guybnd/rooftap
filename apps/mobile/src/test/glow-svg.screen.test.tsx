// GlowSvg draws its gradients only while it has a size above 0 (the Android
// "ending radius must be > 0" launch crash, Dec 21).
import * as React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { Text } from 'react-native';
import { GlowSvg, glowSizeKnown } from '@homeup/ui';

afterEach(cleanup);

const Inside = () => <Text>glow</Text>;

describe('GlowSvg', () => {
  it('reads number sizes at once and leaves percent sizes to the layout', () => {
    expect(glowSizeKnown(120)).toBe(true);
    expect(glowSizeKnown(0)).toBe(false);
    expect(glowSizeKnown('40')).toBe(true);
    expect(glowSizeKnown('150%')).toBeNull();
    expect(glowSizeKnown(undefined)).toBeNull();
  });

  it('draws at once with a size in numbers, and never with a size of 0', () => {
    expect(render(<GlowSvg width={100} height={40}><Inside /></GlowSvg>).container.textContent).toBe('glow');
    expect(render(<GlowSvg width={100} height={0}><Inside /></GlowSvg>).container.textContent).toBe('');
  });

  it('draws nothing with a size in percent until it is laid out', () => {
    expect(render(<GlowSvg width="150%" height="150%"><Inside /></GlowSvg>).container.textContent).toBe('');
  });
});
