// Settings > About & updates > Page switches: how long the last tab switches
// took on this phone, so they can be measured with no computer attached
// (core switch-times.ts, phone lib/switch-times.ts). This run of the app only.
import { Timer } from '@homeup/ui/src/icons';
import { formatSwitchMs, getSectionByPath, switchSummary, type SwitchTime } from '@homeup/core';
import { useSwitchTimes } from '@/lib/switch-times';
import { SettingsInset, SettingsPanel, SettingsReadingRow as Row } from './settings-panel';

function switchMeta(s: SwitchTime): string {
  return `${s.first ? 'First visit' : 'Open already'}. Moved ${formatSwitchMs(s.movedMs)}, settled ${formatSwitchMs(s.settledMs)}, longest stall ${formatSwitchMs(s.longestStallMs)}`;
}

export function SwitchTimesSettings() {
  const list = useSwitchTimes();
  const sum = switchSummary(list);
  return (
    <SettingsPanel
      icon={Timer}
      title="Page switches"
      description="How long the last taps on the tab bar took to show their page on this phone, since the app started."
    >
      <SettingsInset>
        {list.length === 0 ? (
          <Row title="No switches yet" meta="Tap a few tabs, then come back here." value="" />
        ) : (
          <>
            <Row
              title="First visit, usual"
              meta={`${sum.first.count} switches. Settled ${formatSwitchMs(sum.first.settledMs)}`}
              value={formatSwitchMs(sum.first.drawnMs)}
            />
            <Row
              title="Open already, usual"
              meta={`${sum.again.count} switches. Settled ${formatSwitchMs(sum.again.settledMs)}`}
              value={formatSwitchMs(sum.again.drawnMs)}
            />
            {list.map((s, i) => (
              <Row key={`${i}-${s.page}`} title={getSectionByPath(s.page).label} meta={switchMeta(s)} value={formatSwitchMs(s.drawnMs)} />
            ))}
          </>
        )}
      </SettingsInset>
    </SettingsPanel>
  );
}
