'use client';

// A whole number that is typed: "Every 6 months". Phone twin:
// packages/ui/src/components/count-input.tsx.
import { useCountText, type CountInputProps } from '@homeup/core';
import { Input } from './input';

export type { CountInputProps };

export function CountInput({ value, onChangeText, label, id }: CountInputProps) {
  const field = useCountText(value, onChangeText);
  return <Input id={id} inputMode="numeric" value={field.text} onChange={(e) => field.type(e.target.value)} onBlur={field.leave} aria-label={label} />;
}
