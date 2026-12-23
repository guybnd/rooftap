// QA only (HOUP-1046, HOUP-1047): `mobile://dev-bench?scene=stack` draws the
// app's heaviest shared parts from made-up rows, with no account and no
// server, so two builds can be measured on the same drag or scroll on an
// emulator. `pref=pop:light` sets the look first. Dev and perf variants only:
// the store app goes to Home and ignores the link.
//
// - stack: Home's card stack (NowCardPager) with eight cards.
// - list: Cards and ListGroups in a scroll view.
// - box: bare boxes with Pop's uneven corners, one way of drawing per `draw`,
//   to see what one shape costs a frame.
import * as React from 'react';
import { PixelRatio, ScrollView, View, type ViewStyle } from 'react-native';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { POP_LOOKS, isThemePreference, popDropShadow } from '@homeup/core';
import {
  Card,
  ListGroup,
  ListItem,
  ListItemContent,
  ListItemMeta,
  ListItemTitle,
  NowCardPager,
  ScreenBackground,
  Text,
} from '@homeup/ui';
import { ListChecks } from '@homeup/ui/src/icons';
import { Application } from '@/lib/platform/application';
import { isDevVariant } from '@/lib/dev-sign-in';
import { useAppTheme } from '@/lib/theme-context';

const SECTIONS = ['tasks', 'groceries', 'calendar', 'costs'];
const noop = () => {};

const CARDS = Array.from({ length: 8 }, (_, i) => ({
  id: `bench-${i}`,
  sectionId: SECTIONS[i % SECTIONS.length],
  Icon: ListChecks,
  eyebrow: i === 0 ? 'Now' : 'Next up',
  title: `Bench card ${i + 1}`,
  meta: <Text className="text-caption text-muted-foreground">Made-up row</Text>,
  onOpen: noop,
  onComplete: noop,
}));

const LINE = 2.5;
const LOOK = POP_LOOKS.day;
const INK = LOOK.ink;
const UNEVEN: ViewStyle = { borderTopLeftRadius: 22, borderTopRightRadius: 26, borderBottomRightRadius: 20, borderBottomLeftRadius: 28 };
const EVEN: ViewStyle = { borderRadius: 24 };
const EDGE: ViewStyle = { borderWidth: LINE, borderColor: INK };
/** The same line as EDGE, drawn as an outline inside the box: Android strokes it with no clip. */
const LINED: ViewStyle = {
  borderWidth: LINE,
  borderColor: 'transparent',
  outlineWidth: LINE,
  outlineColor: INK,
  outlineStyle: 'solid',
  // Android draws an outline 0.8 px closer in than asked (OutlineDrawable gapBetweenPaths).
  outlineOffset: -LINE + 0.8 / PixelRatio.get(),
};
const DROP: ViewStyle = { boxShadow: popDropShadow('xl', INK) };

const DRAWS: Record<string, ViewStyle> = {
  fill: UNEVEN,
  border: { ...UNEVEN, ...EDGE },
  line: { ...UNEVEN, ...LINED },
  drop: { ...UNEVEN, ...DROP },
  clip: { ...UNEVEN, overflow: 'hidden' },
  'even-border': { ...EVEN, ...EDGE },
  'even-drop': { ...EVEN, ...DROP },
  'even-clip': { ...EVEN, overflow: 'hidden' },
};

export default function DevBenchScreen() {
  const { scene, pref, draw } = useLocalSearchParams<{ scene?: string; pref?: string; draw?: string }>();
  const { setPreference } = useAppTheme();
  const allowed = isDevVariant(Application.applicationId);
  const valid = allowed && isThemePreference(pref);
  React.useEffect(() => {
    if (valid) setPreference(pref);
  }, [valid, pref, setPreference]);
  const insets = useSafeAreaInsets();
  if (!allowed) return <Redirect href="/" />;
  return (
    <ScreenBackground>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: insets.top + 16, paddingBottom: 64, gap: 16 }}>
        {scene === 'list' ? <Lists /> : scene === 'box' ? <Boxes draw={draw ?? 'border'} /> : <Stack />}
      </ScrollView>
    </ScreenBackground>
  );
}

function Stack() {
  return (
    <>
      <NowCardPager items={CARDS} gap={16} />
      <Lists count={2} />
    </>
  );
}

function Lists({ count = 10 }: { count?: number }) {
  return Array.from({ length: count }, (_, i) => (
    <React.Fragment key={i}>
      <Card className="gap-2 p-4">
        <Text className="text-body text-foreground">{`Bench panel ${i + 1}`}</Text>
      </Card>
      <ListGroup>
        {[1, 2, 3].map((row) => (
          <ListItem key={row} className="items-center gap-3">
            <ListItemContent>
              <ListItemTitle>{`Bench row ${row}`}</ListItemTitle>
              <ListItemMeta>
                <Text className="text-caption text-muted-foreground">Made-up row</Text>
              </ListItemMeta>
            </ListItemContent>
          </ListItem>
        ))}
      </ListGroup>
    </React.Fragment>
  ));
}

function Boxes({ draw }: { draw: string }) {
  const style = DRAWS[draw] ?? DRAWS.border;
  return Array.from({ length: 20 }, (_, i) => (
    <View key={i} testID="bench-box" style={[{ height: 140, backgroundColor: LOOK.panel }, style]}>
      <View style={{ height: 60, backgroundColor: LOOK.ticked }} />
    </View>
  ));
}
