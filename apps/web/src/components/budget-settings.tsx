"use client";

import { householdCurrency, useRentBudget } from "@homeup/core";
import { useDataCache } from "@/lib/data-cache";
import { Input } from "@/components/ui/input";
import { FormSection, FieldRow } from "@/components/ui/item-form-sheet";
import { SavingHint, SettingsPanel } from "@/components/settings-panel";
import { Banknote } from "@/components/ui/icons";
export function BudgetSettings() {
  const { userSettings, group } = useDataCache();
  const currencyCode = householdCurrency(group);
  const { min, max, saving, changeMin, changeMax } = useRentBudget(userSettings);

  return (
    <SettingsPanel
      icon={Banknote}
      title="Rent budget"
      description="Listings are tinted by where their weekly rent sits in this range."
    >
      <FormSection>
        <FieldRow label="Weekly rent" hint={`In ${currencyCode} per week`}>
          <div className="flex items-center gap-2">
            <Input
              type="number"
              inputMode="numeric"
              placeholder="Min"
              aria-label="Minimum weekly rent"
              value={min}
              onChange={(e) => changeMin(e.target.value)}
              min={0}
              className="h-9 min-w-0 flex-1 tabular-nums"
            />
            <span className="text-sm text-muted-foreground">to</span>
            <Input
              type="number"
              inputMode="numeric"
              placeholder="Max"
              aria-label="Maximum weekly rent"
              value={max}
              onChange={(e) => changeMax(e.target.value)}
              min={0}
              className="h-9 min-w-0 flex-1 tabular-nums"
            />
          </div>
        </FieldRow>
      </FormSection>
      <SavingHint show={saving} />
    </SettingsPanel>
  );
}
