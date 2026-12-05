// HOUP-91: native port of apps/web/src/components/ui/ingredient-name-input.tsx.
// A single-value text input with autocomplete suggestions — it holds a SINGLE
// free-text value (novel names always allowed) rather than a chip list, so
// typing an ingredient that already exists as a grocery item makes the
// have/need match land.
//
// Same delayed-blur pattern as TagInput (see tag-input.tsx) in place of the
// web version's container `onBlur` + `relatedTarget` check, which has no RN
// equivalent.
import { useRef, useState } from 'react';
import { Pressable, View, type ViewStyle } from 'react-native';
import { POP_INK, VAPOR } from '@homeup/core';
import { Text } from './text';
import { useThemeMaterial } from '../theme/theme-provider';
import { POP_ON_BLOCK_FILL, usePopBlock } from '../theme/sketch';
import { cn } from '../lib/cn';
import { Input } from './input';

const BLUR_CLOSE_DELAY_MS = 150;

export interface IngredientNameInputProps {
  value: string;
  onChange: (next: string) => void;
  /** Candidate names (grocery items + prior recipe ingredients), already deduped. */
  suggestions: string[];
  placeholder?: string;
  /** Optional per-suggestion annotation (e.g. current grocery status label). */
  annotate?: (name: string) => { label: string; className?: string } | null;
  autoFocus?: boolean;
  className?: string;
  /** Classes for the field itself (e.g. `border-0 bg-transparent` for a bare field inside a pill). */
  inputClassName?: string;
  onSubmitEditing?: () => void;
  returnKeyType?: 'done' | 'go' | 'next' | 'search' | 'send';
}

export function IngredientNameInput({
  value,
  onChange,
  suggestions,
  placeholder = 'Ingredient name…',
  annotate,
  autoFocus,
  className,
  inputClassName,
  onSubmitEditing,
  returnKeyType,
}: IngredientNameInputProps) {
  const [focused, setFocused] = useState(false);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const q = value.trim().toLowerCase();

  const matches = (
    q ? suggestions.filter((s) => s.toLowerCase().includes(q)) : focused ? suggestions : []
  )
    .filter((s) => s.toLowerCase() !== q)
    .slice(0, 6);

  // Pop: the menu is a sticker under the field: ink outline, hard drop,
  // white by day and on a bright night block, a purple panel elsewhere at night.
  const material = useThemeMaterial();
  const onBlock = usePopBlock() !== null;
  const night = material.pop && material.scheme === 'dark';
  const popMenu: ViewStyle | undefined = material.pop
    ? {
        borderWidth: 2.5,
        borderColor: night ? VAPOR.ink : POP_INK,
        borderRadius: 16,
        backgroundColor: night && !onBlock ? VAPOR.panel : POP_ON_BLOCK_FILL,
        boxShadow: `4px 5px 0px 0px ${night ? VAPOR.pink : POP_INK}`,
        marginTop: 8,
        overflow: 'visible',
      }
    : undefined;
  const popRule: ViewStyle | undefined = material.pop ? { borderTopWidth: 2, borderColor: night ? (onBlock ? VAPOR.ink : VAPOR.divider) : POP_INK } : undefined;

  return (
    <View className={cn('relative', className)}>
      <Input
        value={value}
        autoFocus={autoFocus}
        autoComplete="off"
        onChangeText={onChange}
        onFocus={() => {
          if (blurTimer.current) {
            clearTimeout(blurTimer.current);
            blurTimer.current = null;
          }
          setFocused(true);
        }}
        onBlur={() => {
          blurTimer.current = setTimeout(() => setFocused(false), BLUR_CLOSE_DELAY_MS);
        }}
        onSubmitEditing={onSubmitEditing}
        returnKeyType={returnKeyType}
        placeholder={placeholder}
        className={inputClassName}
      />
      {focused && matches.length > 0 && (
        <View className={cn('absolute inset-x-0 top-full z-10 mt-1 rounded-lg border border-border bg-popover', !popMenu && 'overflow-hidden')} style={popMenu}>
          {matches.map((s, n) => {
            const note = annotate?.(s) ?? null;
            return (
              <Pressable
                key={s}
                onPress={() => onChange(s)}
                className="flex-row items-center justify-between gap-2 px-3 py-2"
                style={popMenu ? [{ paddingVertical: 10, paddingHorizontal: 14 }, n > 0 && popRule] : undefined}
              >
                <Text numberOfLines={1} className="min-w-0 flex-1 text-sm text-popover-foreground">
                  {s}
                </Text>
                {note && (
                  <Text className={cn('shrink-0 text-xs', popMenu ? 'font-semibold text-muted-foreground' : (note.className ?? 'text-muted-foreground'))}>
                    {note.label}
                  </Text>
                )}
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}
