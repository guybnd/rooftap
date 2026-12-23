// HOUP-434: a Shopper list row (Hearth §6), shared by the Shopper screen and
// the capture sheet's search results. Leading: the Shopper tile. Content: the
// item, then its deal word in a status hue (H2, a word only) and one
// fragment. Trailing: the cheapest price over a 52px trend (H3).
// Web twin: apps/web/src/app/shopper/want-row.tsx.
import { Text, ListItem, ListItemContent, ListItemTitle, ListItemMeta, ListItemTrailing, LeadingTile, memoRow } from '@homeup/ui';
import { formatMoney, hitTarget, wantStatusWord, type ShopperRowSummary } from '@homeup/core';
import { ShoppingBag } from '@homeup/ui/src/icons';
import { Sparkline } from './price-chart';

/** Draws again only when what it shows changes (ui memoRow), not on every render of the screen around it. */
export const WantRow = memoRow(WantRowView);

function WantRowView({ row, currency, onPress }: { row: ShopperRowSummary; currency: string; onPress: () => void }) {
  const { want, verdict, trend } = row;
  const status = wantStatusWord(row);
  const fragment =
    want.status === 'bought'
      ? want.bought_at
        ? `bought ${new Date(want.bought_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`
        : 'bought'
      : want.target_cents != null && !hitTarget(want)
        ? `target ${formatMoney(want.target_cents, { currency })}`
        : verdict.stats && verdict.rating
          ? `usual ${formatMoney(verdict.stats.median, { currency })}`
          : want.best_store ?? null;

  return (
    <ListItem onPress={onPress}>
      <LeadingTile sectionId="shopper" Icon={ShoppingBag} size="md" />
      <ListItemContent>
        <ListItemTitle>{want.title}</ListItemTitle>
        <ListItemMeta>
          <Text numberOfLines={1} className="text-caption text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
            {status && <Text className={`text-caption font-medium ${status.className}`}>{status.text}</Text>}
            {status && fragment ? ' · ' : ''}
            {fragment}
          </Text>
        </ListItemMeta>
      </ListItemContent>
      <ListItemTrailing className="flex-col items-end gap-1">
        <Text className="text-sm font-semibold text-foreground" style={{ fontVariant: ['tabular-nums'] }}>
          {want.best_cents != null ? formatMoney(want.best_cents, { currency }) : ''}
        </Text>
        {want.status !== 'bought' && <Sparkline series={trend} rating={verdict.rating} />}
      </ListItemTrailing>
    </ListItem>
  );
}
