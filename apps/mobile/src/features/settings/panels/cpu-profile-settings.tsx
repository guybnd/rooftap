// Settings > About & updates > CPU profile: records what the app's JavaScript does for 10 seconds and saves
// it to Downloads, so a slow page switch can be measured on the phone itself (lib/cpu-profile.ts, HOUP-960).
import * as React from 'react';
import { Gauge } from '@homeup/ui/src/icons';
import { CPU_PROFILE_MS, cpuProfileAvailable, cpuProfileFileName, cpuProfileRunning, recordCpuProfile } from '@/lib/cpu-profile';
import { SettingsInset, SettingsPanel, SettingsReadingRow as Row } from './settings-panel';

type State = { kind: 'idle' } | { kind: 'recording' } | { kind: 'saved'; path: string } | { kind: 'failed'; message: string };

export function CpuProfileSettings() {
  const [state, setState] = React.useState<State>(() => (cpuProfileRunning() ? { kind: 'recording' } : { kind: 'idle' }));
  const available = cpuProfileAvailable();
  const seconds = Math.round(CPU_PROFILE_MS / 1000);
  const follow = React.useCallback((run: Promise<string>) => {
    run
      .then((path) => setState({ kind: 'saved', path }))
      .catch((error: unknown) => setState({ kind: 'failed', message: error instanceof Error ? error.message : String(error) }));
  }, []);
  const record = React.useCallback(() => {
    setState({ kind: 'recording' });
    follow(recordCpuProfile());
  }, [follow]);

  // Opened again while a recording runs: hear when it ends.
  React.useEffect(() => {
    if (cpuProfileRunning()) follow(recordCpuProfile());
  }, [follow]);

  let row: React.ReactNode;
  if (!available) row = <Row title="Record a profile" meta="Needs the next app update." value="" />;
  else if (state.kind === 'recording') row = <Row title="Recording" meta="Use the app as usual: switch pages, open lists." value={`${seconds} s`} />;
  else
    row = (
      <Row
        title="Record a profile"
        meta={state.kind === 'saved' ? `Saved to Downloads as ${cpuProfileFileName(state.path)}` : state.kind === 'failed' ? state.message : `Records ${seconds} seconds and saves the file to Downloads.`}
        value="Start"
        onPress={record}
      />
    );

  return (
    <SettingsPanel icon={Gauge} title="CPU profile" description="What the app's code does on this phone, for finding slow spots.">
      <SettingsInset>{row}</SettingsInset>
    </SettingsPanel>
  );
}
