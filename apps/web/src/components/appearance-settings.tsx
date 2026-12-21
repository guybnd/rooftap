"use client";

import { PanelLeft, PanelTop, Palette } from "@/components/ui/icons";
import { preferenceFamily, setNavSpeed, setPopGraffiti, setPopKeywords, useNavSpeed, usePopGraffiti, usePopKeywords, useSoundsSwitch, type NavSpeed } from "@homeup/core";
import { ThemeSwitcher } from "@/components/theme-switcher";
import { SettingsChoiceRow, SettingsInset, SettingsLabel, SettingsPanel, SettingsSwitchRow } from "@/components/settings-panel";
import { setDesktopLayout, useDesktopLayout } from "@/lib/desktop-layout";
import { useTheme } from "@/components/theme-provider";
import { themePreferenceLabel } from "@/lib/themes";

const NAV_SPEED_CHOICES: { id: NavSpeed; title: string; description: string }[] = [
  { id: "fast", title: "Fast", description: "Pages snap into place" },
  { id: "smooth", title: "Smooth", description: "Pages and the colour glow glide in a little slower" },
  { id: "plain", title: "Plain", description: "Pages just shift over. The tab bar still marks where you are" },
];

export function AppearanceSettings() {
  const layout = useDesktopLayout();
  const speed = useNavSpeed();
  const { preference } = useTheme();
  const keywords = usePopKeywords();
  const graffiti = usePopGraffiti();
  const [soundsOn, setSoundsOn] = useSoundsSwitch();
  return (
    <SettingsPanel icon={Palette} title="Appearance" summary={themePreferenceLabel(preference)}>
      <ThemeSwitcher />
      {preferenceFamily(preference) === "pop" && (
        <SettingsInset>
          <SettingsSwitchRow
            title="Pictures for familiar things"
            description="A row about the dentist, the bins or a birthday shows a matching picture."
            checked={keywords}
            onChange={setPopKeywords}
          />
          <SettingsSwitchRow
            title="Graffiti"
            description="Doodles behind each page by day, in that page's colours."
            checked={graffiti}
            onChange={setPopGraffiti}
          />
        </SettingsInset>
      )}
      {/* Hearth §13 "Desktop shell": per browser, and only on wide screens (phones keep the tab bar). */}
      <div className="hidden space-y-2 md:block">
        <SettingsLabel>Layout on wide screens</SettingsLabel>
        <SettingsInset role="radiogroup" aria-label="Layout on wide screens">
          <SettingsChoiceRow
            selected={layout === "top"}
            onSelect={() => setDesktopLayout("top")}
            leading={<PanelTop className="h-5 w-5" />}
            title="Top bar"
            description="Tiles across the top, pages laid out in columns"
          />
          <SettingsChoiceRow
            selected={layout === "classic"}
            onSelect={() => setDesktopLayout("classic")}
            leading={<PanelLeft className="h-5 w-5" />}
            title="Classic sidebar"
            description="Tiles in a side bar, pages in one column"
          />
        </SettingsInset>
      </div>
      {/* Hearth §8 "Navigation speed": per device, shared by the page shift, the pebble and the glow. */}
      <div className="space-y-2">
        <SettingsLabel>Animation speed</SettingsLabel>
        <SettingsInset role="radiogroup" aria-label="Animation speed">
          {NAV_SPEED_CHOICES.map((choice) => (
            <SettingsChoiceRow
              key={choice.id}
              selected={choice.id === speed}
              onSelect={() => setNavSpeed(choice.id)}
              title={choice.title}
              description={choice.description}
            />
          ))}
        </SettingsInset>
      </div>
      {/* HOUP-921: one switch for every sound in the app, on this device. */}
      <div className="space-y-2">
        <SettingsLabel>Sounds</SettingsLabel>
        <SettingsInset>
          <SettingsSwitchRow
            title="Play sounds"
            description="A short, quiet sound when you send a comment and when a reply comes in."
            checked={soundsOn}
            onChange={setSoundsOn}
          />
        </SettingsInset>
      </div>
    </SettingsPanel>
  );
}
