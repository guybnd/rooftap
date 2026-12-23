// HOUP-434: one Shopper item. The Hero is the cheapest price found (H1), the
// verdict line under it says how good a deal that is, the history card owns
// its range picker (H5), and "Where to buy" lists every store's price,
// nearest stock first at the same price. Plan to buy is the one primary
// action: a to-do (shopper.tasks) and a planned cost (shopper.costs), each
// only while its module is on. Web twin: apps/web/src/app/shopper/[id]/page.tsx.
import * as React from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, ExternalLink, Pencil, RefreshCw, X } from '@homeup/ui/src/icons';
import {
  Text,
  Button,
  Card,
  HeroLede,
  Input,
  ListGroup,
  ListItem,
  ListItemContent,
  ListItemMeta,
  ListItemTitle,
  ListItemTrailing,
  LoadingPage, ScreenBackground,
  SegmentedControl,
  cn,
  OfflineNote,
} from '@homeup/ui';
import { PRICE_RANGES, timeAgo, useManualPriceForm, useShopperItem, type ManualPriceFormProps, type ShopperOfferRow } from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { NoGroupScreen } from '@/components/no-group-screen';
import { useOpenRoute } from '@/lib/tab-routes';
import { PriceChart } from '@/features/shopper/price-chart';
import { WantFormSheet } from '@/features/shopper/want-form-sheet';
import { shopperApi } from '@/features/shopper/shopper-api';

export default function ShopperItemScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const openRoute = useOpenRoute();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { group, currentUserId, isOnline, loading: cacheLoading } = useDataCache();
  const page = useShopperItem({ id, groupId: group?.id, currentUserId, isOnline, api: shopperApi, leave: () => openRoute('/shopper') });
  const { want, currency, check, history, priceForm, editSheet } = page;

  if (cacheLoading) {
    return <LoadingPage />;
  }
  if (!group) return <NoGroupScreen />;
  if (!page.ready) return <LoadingPage />;
  if (!want) {
    return (
      <ScreenBackground className="items-center justify-center gap-3 p-6">
        <Text className="text-muted-foreground">Item not found.</Text>
        <Button variant="outline" size="sm" onPress={() => openRoute('/shopper')}>
          <Text className="text-sm font-medium text-foreground">Back to Shopper</Text>
        </Button>
      </ScreenBackground>
    );
  }

  return (
    <ScreenBackground>
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-4 p-4"
        contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: insets.bottom + 32 }}
        keyboardShouldPersistTaps="handled"
      >
        <View className="flex-row items-center gap-2">
          <Pressable
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Back"
            className="-ml-2 h-11 w-11 items-center justify-center rounded-lg"
          >
            <ArrowLeft size={20} className="text-muted-foreground" />
          </Pressable>
          <Text numberOfLines={1} className="min-w-0 flex-1 text-micro-label uppercase text-muted-foreground">
            {want.title}
          </Text>
          <Pressable
            onPress={check.run}
            disabled={check.busy || !check.canRun}
            accessibilityRole="button"
            accessibilityLabel="Check prices now"
            className={cn('h-11 w-11 items-center justify-center rounded-lg', !check.canRun && 'opacity-40')}
          >
            {check.busy ? <ActivityIndicator size="small" /> : <RefreshCw size={18} className="text-muted-foreground" />}
          </Pressable>
          <Pressable
            onPress={page.edit}
            accessibilityRole="button"
            accessibilityLabel="Edit item"
            className="h-11 w-11 items-center justify-center rounded-lg"
          >
            <Pencil size={18} className="text-muted-foreground" />
          </Pressable>
        </View>
        <OfflineNote about="prices" />

        <View className="gap-1.5">
          <HeroLede {...page.hero} />
          {page.verdictLine && <Text className={cn('text-sm font-semibold', page.verdictLine.className)}>{page.verdictLine.text}</Text>}
        </View>

        {/* History: one card, its range picker in the header (H5). */}
        <Card className="gap-3 rounded-3xl px-4">
          <View className="flex-row items-center justify-between gap-3">
            <Text className="text-micro-label uppercase text-muted-foreground">Price history</Text>
            <SegmentedControl accessibilityLabel="Range" size="sm" fitContent value={history.range} onChange={history.setRange} options={PRICE_RANGES} />
          </View>
          <PriceChart {...history.chart} />
        </Card>

        <View className="gap-2">
          <View className="flex-row items-center justify-between px-1">
            <Text className="text-micro-label uppercase text-muted-foreground">Where to buy</Text>
            <Pressable
              onPress={priceForm.toggle}
              accessibilityRole="button"
              hitSlop={8}
              className="min-h-11 justify-center"
            >
              <Text className="text-sm font-medium text-primary">{priceForm.open ? 'Cancel' : 'Add a price'}</Text>
            </Pressable>
          </View>
          {priceForm.open && <OfflineNote about="control" />}
          {priceForm.open && <ManualPriceForm {...priceForm.form} />}
          {page.offers.length === 0 ? (
            <Text className="px-1 py-4 text-sm text-muted-foreground">{page.nothingFound}</Text>
          ) : (
            <ListGroup>
              {page.offers.map((row) => (
                <OfferRow key={row.offer.id} {...row} />
              ))}
            </ListGroup>
          )}
          {!!page.sourcesLine && <Text className="px-1 text-xs text-muted-foreground">{page.sourcesLine}</Text>}
        </View>

        {page.deals.length > 0 && (
          <View className="gap-2">
            <Text className="px-1 text-micro-label uppercase text-muted-foreground">Deals people shared</Text>
            <ListGroup>
              {page.deals.map((d) => (
                <ListItem key={d.url} onPress={() => void Linking.openURL(d.url)} accessibilityRole="link">
                  <ListItemContent>
                    <ListItemTitle numberOfLines={2}>{d.title}</ListItemTitle>
                    <ListItemMeta>
                      <Text className="text-caption text-muted-foreground">
                        {d.source}
                        {d.posted_at ? ` · ${timeAgo(d.posted_at)}` : ''}
                      </Text>
                    </ListItemMeta>
                  </ListItemContent>
                  <ListItemTrailing>
                    <ExternalLink size={16} className="text-muted-foreground" />
                  </ListItemTrailing>
                </ListItem>
              ))}
            </ListGroup>
          </View>
        )}

        {page.buttons && (
          <View className="flex-row gap-2 pt-2">
            <Button variant="secondary" className="h-12 flex-1 rounded-2xl" onPress={page.buttons.second.run}>
              <Text className="text-sm font-semibold text-foreground">{page.buttons.second.label}</Text>
            </Button>
            <Button className="h-12 flex-1 rounded-2xl" onPress={page.buttons.main.run}>
              <Text className="text-sm font-semibold text-primary-foreground">{page.buttons.main.label}</Text>
            </Button>
          </View>
        )}
      </ScrollView>

      {editSheet.value && (
        <WantFormSheet
          open={editSheet.open}
          onOpenChange={(open) => !open && editSheet.hide()}
          want={want}
          groupId={group.id}
          currency={currency}
          onSave={page.save}
          onDelete={page.remove}
        />
      )}
    </ScreenBackground>
  );
}

function OfferRow({ offer, meta, price, onRemove }: ShopperOfferRow) {
  const url = offer.url;
  return (
    <ListItem onPress={url ? () => void Linking.openURL(url) : undefined} accessibilityRole={url ? 'link' : undefined}>
      <ListItemContent>
        <ListItemTitle>{offer.store}</ListItemTitle>
        {!!meta && (
          <ListItemMeta>
            <Text
              className={cn('text-caption', offer.in_stock === false ? 'text-warning' : 'text-muted-foreground')}
              style={{ fontVariant: ['tabular-nums'] }}
            >
              {meta}
            </Text>
          </ListItemMeta>
        )}
      </ListItemContent>
      <ListItemTrailing>
        <Text className="text-sm font-semibold text-foreground" style={{ fontVariant: ['tabular-nums'] }}>
          {price}
        </Text>
        {onRemove && (
          <Pressable
            onPress={onRemove}
            accessibilityRole="button"
            accessibilityLabel={`Remove the price from ${offer.store}`}
            hitSlop={8}
            className="-mr-2 h-9 w-9 items-center justify-center rounded-lg"
          >
            <X size={16} className="text-muted-foreground" />
          </Pressable>
        )}
      </ListItemTrailing>
    </ListItem>
  );
}

function ManualPriceForm({ currency, disabled, onSubmit }: ManualPriceFormProps) {
  const form = useManualPriceForm({ disabled, onSubmit });
  return (
    <Card className="gap-2 rounded-3xl px-4">
      <View className="flex-row gap-2">
        <Input accessibilityLabel="Store" placeholder="Store" value={form.store} onChangeText={form.setStore} autoFocus className="flex-1" />
        <Input
          accessibilityLabel={`Price in ${currency}`}
          placeholder="Price"
          keyboardType="decimal-pad"
          value={form.price}
          onChangeText={form.setPrice}
          className="w-28"
        />
      </View>
      <Input
        accessibilityLabel="Link (optional)"
        placeholder="Link (optional)"
        value={form.url}
        onChangeText={form.setUrl}
        autoCapitalize="none"
        keyboardType="url"
      />
      <Button variant="secondary" onPress={() => void form.submit()} disabled={!form.canSave}>
        <Text className="text-sm font-semibold text-foreground">Save price</Text>
      </Button>
    </Card>
  );
}
