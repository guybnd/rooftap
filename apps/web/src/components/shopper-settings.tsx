"use client";

// HOUP-437: Settings > Shopper. The price sources that apply to this
// household on this server, each with a switch. A switched-off source isn't
// asked for prices, stores or deals; prices it already found stay until the
// next check replaces them. Saves on toggle, no Save (M4).
// Native twin: apps/mobile/src/features/settings/panels/shopper-settings.tsx.
import { ShoppingBag } from "@/components/ui/icons";
import { sourceCapabilityLabel, useShopperSources } from "@homeup/core";
import { shopperApi } from "@/lib/shopper-api";
import { SettingsInset, SettingsPanel, SettingsSwitchRow } from "@/components/settings-panel";

export function ShopperSettings() {
  const { sources, failed, canSwitch, toggle } = useShopperSources(shopperApi);

  return (
    <SettingsPanel
      icon={ShoppingBag}
      title="Price sources"
      description="Where Shopper looks for prices, stores and deals for your household. You can always add a price by hand."
    >
      {failed ? (
        <p className="text-sm text-muted-foreground">Couldn&apos;t load the sources. Check your connection and try again.</p>
      ) : sources === null ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : sources.length === 0 ? (
        <p className="text-sm text-muted-foreground">No price sources cover your region on this server yet.</p>
      ) : (
        <SettingsInset>
          {sources.map((s) => (
            <SettingsSwitchRow
              key={s.id}
              title={s.name}
              description={[sourceCapabilityLabel(s.capabilities), s.attribution].filter(Boolean).join(" · ")}
              checked={s.enabled !== false}
              disabled={!canSwitch}
              onChange={(next) => toggle(s.id, next)}
            />
          ))}
        </SettingsInset>
      )}
      {!canSwitch && sources && sources.length > 0 && (
        <p className="text-xs text-muted-foreground">Update your server to switch sources on and off.</p>
      )}
    </SettingsPanel>
  );
}
