// Draw a part only once its motion first starts. A part that stays hidden
// until a scroll or a gesture moves it (the hour chart in the folded bar)
// was drawn on every visit, also where nobody scrolled. `useFirstMove` turns
// true the first time `value` leaves 0 and stays true, so the part mounts on
// the first fold and keeps its views after that (Guy's pick B, Dec 21).
import * as React from 'react';
import { runOnJS, useAnimatedReaction, type SharedValue } from 'react-native-reanimated';

/** True from the first frame `value` is above 0 (true at once if it already is). No value: always true. */
export function useFirstMove(value: SharedValue<number> | undefined): boolean {
  const [moved, setMoved] = React.useState(() => !value || value.value > 0);
  useAnimatedReaction(
    () => (value ? value.value > 0 : true),
    (now, before) => {
      if (now && !before) runOnJS(setMoved)(true);
    },
    [value],
  );
  return moved || !value;
}
