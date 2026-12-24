// QA only (HOUP-719): `mobile://dev-loading-shape` shows the shared loading
// shape for 2.5 s, then a Groceries-like page made of the real shared parts
// replaces it, so the shape and the swap can be filmed next to the pick
// page's mock. On a real phone the shape rarely shows: the rows usually come
// with the household, before any page opens. Dev variant only: the store app
// goes to Home and ignores the link.
import * as React from 'react';
import { Redirect } from 'expo-router';
import { Application } from '@/lib/platform/application';
import { ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArriveScope,
  HeroLede,
  ListGroup,
  ListItem,
  ListItemContent,
  ListItemMeta,
  ListItemTitle,
  ScreenBackground,
  SkeletonPage,
  Text,
} from '@homeup/ui';
import { isDevVariant } from '@/lib/dev-sign-in';

const HOLD_MS = 2500;
const ROWS = [
  { name: 'Milk 2L', meta: 'Coles, added by Dana' },
  { name: 'Sourdough', meta: 'Bakery' },
  { name: 'Bananas', meta: '6' },
  { name: 'Eggs', meta: 'Free range, 12' },
];

export default function DevLoadingShapeScreen() {
  if (!isDevVariant(Application.applicationId)) return <Redirect href="/" />;
  return (
    <ArriveScope closed>
      <LoadingThenContent />
    </ArriveScope>
  );
}

function LoadingThenContent() {
  const insets = useSafeAreaInsets();
  const [loading, setLoading] = React.useState(true);
  React.useEffect(() => {
    const timer = setTimeout(() => setLoading(false), HOLD_MS);
    return () => clearTimeout(timer);
  }, []);
  if (loading) return <SkeletonPage />;
  return (
    <ScreenBackground>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, paddingTop: insets.top + 16, gap: 16 }}>
        <HeroLede value="4" label="To buy" />
        <ListGroup>
          {ROWS.map((row) => (
            <ListItem key={row.name} className="items-center gap-3">
              <ListItemContent>
                <ListItemTitle>{row.name}</ListItemTitle>
                <ListItemMeta>
                  <Text className="text-caption text-muted-foreground">{row.meta}</Text>
                </ListItemMeta>
              </ListItemContent>
            </ListItem>
          ))}
        </ListGroup>
      </ScrollView>
    </ScreenBackground>
  );
}
