// A whole number that is typed: "Every 6 months". Web twin:
// apps/web/src/components/ui/count-input.tsx.
import { useCountText, type CountInputProps } from '@homeup/core';
import { Input } from './input';

export type { CountInputProps };

export function CountInput({ value, onChangeText, label, id }: CountInputProps) {
  const field = useCountText(value, onChangeText);
  return <Input nativeID={id} keyboardType="number-pad" selectTextOnFocus value={field.text} onChangeText={field.type} onBlur={field.leave} accessibilityLabel={label} />;
}
