import * as React from 'react';
import { AccessibilityInfo } from 'react-native';

/** True while a screen reader (TalkBack, VoiceOver) is on. False until the first answer comes back. */
export function useScreenReader(): boolean {
  const [on, setOn] = React.useState(false);
  React.useEffect(() => {
    let live = true;
    AccessibilityInfo.isScreenReaderEnabled()
      .then((v) => {
        if (live) setOn(v);
      })
      .catch(() => {
        // No answer means no reader we know of: the default (off) stands, and the change listener still corrects it.
      });
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', setOn);
    return () => {
      live = false;
      sub?.remove();
    };
  }, []);
  return on;
}
