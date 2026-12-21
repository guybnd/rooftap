// Settings > About & updates > Memory: how much memory the app's JavaScript
// holds on this phone, what the local copy of each synced table weighs, and
// which tab pages are kept ready, so memory can be measured with no computer
// attached (core memory-reading.ts, phone lib/memory-reading.ts).
import * as React from 'react';
import { MemoryStick } from '@homeup/ui/src/icons';
import { formatBytes, formatNumber, getSectionByPath, type HeapReading } from '@homeup/core';
import { readMemory, useLastBackgroundHeaps, type MemoryReading } from '@/lib/memory-reading';
import { SettingsInset, SettingsLabel, SettingsPanel, SettingsReadingRow as Row } from './settings-panel';

function heapMeta(reading: MemoryReading | null, h: HeapReading | null): string {
  if (!reading) return 'Reading…';
  if (!h) return 'Not available on this build.';
  return `${formatBytes(h.usedBytes)} in use, ${formatBytes(h.outsideBytes)} outside the heap, ${formatNumber(h.collections)} clean-ups`;
}

export function MemorySettings() {
  const [reading, setReading] = React.useState<MemoryReading | null>(null);
  const background = useLastBackgroundHeaps();
  const live = React.useRef(true);
  const latest = React.useRef(0);
  const read = React.useCallback(() => {
    // Only the newest reading lands, however fast the taps.
    const id = ++latest.current;
    readMemory().then((r) => live.current && id === latest.current && setReading(r), () => {});
  }, []);
  // After the panel has drawn (a frame later), not in its first frame; the size query runs off the JS thread.
  React.useEffect(() => {
    live.current = true;
    const frame = requestAnimationFrame(read);
    return () => {
      live.current = false;
      cancelAnimationFrame(frame);
    };
  }, [read]);

  return (
    <SettingsPanel
      icon={MemoryStick}
      title="Memory"
      description="How much memory the app holds on this phone right now. Android closes the biggest apps first when they are in the background. Tap a line to read again."
    >
      <SettingsInset>
        <Row title="App code and data" meta={heapMeta(reading, reading?.app ?? null)} value={formatBytes(reading?.app?.heapBytes ?? null)} onPress={read} />
        <Row title="Animations" meta={heapMeta(reading, reading?.ui ?? null)} value={formatBytes(reading?.ui?.heapBytes ?? null)} onPress={read} />
        <Row
          title="Last time in the background"
          meta={background ? `App ${formatBytes(background.app?.heapBytes ?? null)}, animations ${formatBytes(background.ui?.heapBytes ?? null)}` : 'Leave the app and come back to see it.'}
          value={background ? formatBytes((background.app?.heapBytes ?? 0) + (background.ui?.heapBytes ?? 0)) : ''}
        />
        <Row
          title="Pages opened"
          meta={reading?.pages.length ? `Kept ready since the app started: ${reading.pages.map((p) => getSectionByPath(p).label).join(', ')}` : 'None yet.'}
          value={reading ? formatNumber(reading.pages.length) : ''}
          onPress={read}
        />
      </SettingsInset>
      <SettingsLabel className="mt-3">Saved on this phone</SettingsLabel>
      <SettingsInset className="mt-1.5">
        <Row title="All saved data" meta="The app keeps a copy of each list it has opened in memory too." value={formatBytes(reading?.stored.totalBytes ?? null)} onPress={read} />
        {reading?.stored.tables.map((t) => <Row key={t.name} title={t.name} value={formatBytes(t.bytes)} />)}
        {reading && reading.stored.restBytes > 0 ? <Row title="Everything else" value={formatBytes(reading.stored.restBytes)} /> : null}
      </SettingsInset>
    </SettingsPanel>
  );
}
