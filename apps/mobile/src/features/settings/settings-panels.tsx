// A settings page's stack of panels: the first panel in the first frame, the
// rest one frame later (shared DrawLater). Every settings page draws through
// it (the Settings tabs, a module's settings and their tabs), so a panel below
// the fold never holds up the tap that opened the page: Settings > About built
// its whole stack in one frame and took about 2 s on a phone (HOUP-985 guard:
// test/settings-panels.screen.test.tsx).
import * as React from 'react';
import { DrawLater } from '@homeup/ui';

export function SettingsPanels({ panels, now = 1 }: { panels: readonly React.ComponentType[]; now?: number }) {
  const first = panels.slice(0, now);
  const rest = panels.slice(now);
  return (
    <>
      {first.map((Panel, i) => (
        <Panel key={i} />
      ))}
      {rest.length > 0 && (
        <DrawLater>
          {rest.map((Panel, i) => (
            <Panel key={now + i} />
          ))}
        </DrawLater>
      )}
    </>
  );
}
