"use client";

// The three levels an app can have (core app-access.ts), as one pick-one list
// with a line on each: on the connect screen, on an app in Settings and on the
// bot API key. Native twin: apps/mobile/src/features/settings/panels/app-access-choices.tsx.
import { APP_ACCESS_LEVELS, type AppAccess } from "@homeup/core";
import { SettingsChoiceRow, SettingsInset } from "@/components/settings-panel";

export function AppAccessChoices({
  value,
  onChange,
  disabled,
}: {
  /** Null while nothing is chosen. */
  value: AppAccess | null;
  onChange: (next: AppAccess) => void;
  disabled?: boolean;
}) {
  return (
    <SettingsInset role="radiogroup" aria-label="What can it do?">
      {APP_ACCESS_LEVELS.map((level) => (
        <SettingsChoiceRow
          key={level.value}
          selected={level.value === value}
          onSelect={() => level.value !== value && onChange(level.value)}
          title={level.label}
          description={level.description}
          disabled={disabled}
        />
      ))}
    </SettingsInset>
  );
}
