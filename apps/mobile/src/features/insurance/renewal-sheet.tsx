// Insurance: "Check prices" before a renewal. The renewal price against
// today's, what to check from the policy's own fields, the region's places to
// compare, the quotes the household got, and Renew. Every suggestion carries
// the advice note: general information, never advice, and no affiliate links.
// Web twin: apps/web/src/app/insurance/renewal-sheet.tsx.
import * as React from 'react';
import { Linking, Pressable, View } from 'react-native';
import { Check, ExternalLink, Info, Phone, X } from '@homeup/ui/src/icons';
import {
  BottomSheet,
  BottomSheetScrollView,
  Button,
  Input,
  ListGroup,
  ListItem,
  ListItemContent,
  ListItemMeta,
  ListItemTitle,
  ListItemTrailing,
  Text,
  cn, CardBox } from '@homeup/ui';
import { policyMoney, renewButtonLabel, INSURANCE_ADVICE_NOTE, type RenewalSheetProps, useRenewalSheet, quotePricePlaceholder } from '@homeup/core';

export function RenewalSheet({ open, onOpenChange, policy, api, region }: RenewalSheetProps) {
  const sheet = useRenewalSheet({ policy, api, region, onOpenChange });
  const { changeLine, rising, checks, sites, price, setPrice, savePrice, quoteFrom, setQuoteFrom, quotePrice, setQuotePrice, addQuote } = sheet;

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} className="pb-4" keyboardAware>
      <BottomSheetScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="gap-4 px-4 pb-6">
        <View>
          <Text className="text-caption text-muted-foreground">
            {policy.title} renewal{policy.provider ? ` with ${policy.provider}` : ''}
          </Text>
          {policy.renewal_premium_cents != null ? (
            <>
              <Text className="font-heading text-hero-section tabular-nums text-foreground">{policyMoney(policy, api.home, policy.renewal_premium_cents)}</Text>
              {changeLine ? <Text className={cn('text-sm', rising ? 'text-warning' : 'text-muted-foreground')}>{changeLine}</Text> : null}
            </>
          ) : (
            <View className="mt-2 flex-row gap-2">
              <View className="flex-1">
                <Input keyboardType="decimal-pad" value={price} onChangeText={setPrice} placeholder="Renewal price, from the letter" accessibilityLabel="Renewal price" className="tabular-nums" onSubmitEditing={savePrice} />
              </View>
              <Button variant="secondary" onPress={savePrice} disabled={!sheet.canSavePrice}>
                <Text className="text-sm font-medium text-secondary-foreground">Save</Text>
              </Button>
            </View>
          )}
        </View>

        {checks.length > 0 && (
          <CardBox className="gap-2 rounded-2xl bg-card p-4">
            <Text className="font-heading text-sm font-semibold text-foreground">Before you renew</Text>
            {checks.map((c) => (
              <View key={c} className="flex-row gap-2">
                <Check size={16} className="mt-0.5 shrink-0 text-success" />
                <Text className="min-w-0 flex-1 text-sm text-muted-foreground">{c}</Text>
              </View>
            ))}
          </CardBox>
        )}

        {(sites.length > 0 || !!sheet.claimsHref) && (
          <View className="gap-2">
            <Text className="px-1 text-sm font-medium text-muted-foreground">Places to compare</Text>
            <ListGroup>
              {sites.map((s) => (
                <ListItem key={s.url} accessibilityRole="link" onPress={() => void Linking.openURL(s.url)}>
                  <ListItemContent>
                    <ListItemTitle>{s.name}</ListItemTitle>
                    <ListItemMeta>
                      <Text className="text-caption text-muted-foreground">{s.about}</Text>
                    </ListItemMeta>
                  </ListItemContent>
                  <ListItemTrailing>
                    <ExternalLink size={16} className="text-muted-foreground" />
                  </ListItemTrailing>
                </ListItem>
              ))}
              {sheet.claimsHref ? (
                <ListItem accessibilityRole="link" onPress={() => void Linking.openURL(sheet.claimsHref!)}>
                  <ListItemContent>
                    <ListItemTitle>Call {policy.provider ?? 'your insurer'}</ListItemTitle>
                    <ListItemMeta>
                      <Text className="text-caption text-muted-foreground">Ask them to match your best quote</Text>
                    </ListItemMeta>
                  </ListItemContent>
                  <ListItemTrailing>
                    <Phone size={16} className="text-muted-foreground" />
                  </ListItemTrailing>
                </ListItem>
              ) : null}
            </ListGroup>
          </View>
        )}

        <View className="gap-2">
          <Text className="px-1 text-sm font-medium text-muted-foreground">Quotes you got</Text>
          {policy.quotes.length > 0 && (
            <ListGroup>
              {policy.quotes.map((q, i) => (
                <ListItem key={`${q.provider}-${q.on}-${i}`}>
                  <ListItemContent>
                    <ListItemTitle>{q.provider}</ListItemTitle>
                  </ListItemContent>
                  <ListItemTrailing className="flex-row items-center gap-2">
                    <Text className="text-sm tabular-nums text-foreground">{policyMoney(policy, api.home, q.cents)}</Text>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Remove the ${q.provider} quote`} hitSlop={8} onPress={() => api.removeQuote(policy, i)}>
                      <X size={16} className="text-muted-foreground" />
                    </Pressable>
                  </ListItemTrailing>
                </ListItem>
              ))}
            </ListGroup>
          )}
          <View className="flex-row gap-2">
            <View className="flex-1">
              <Input value={quoteFrom} onChangeText={setQuoteFrom} placeholder="Insurer" accessibilityLabel="Quote from" maxLength={120} />
            </View>
            <View className="w-24">
              <Input keyboardType="decimal-pad" value={quotePrice} onChangeText={setQuotePrice} placeholder={quotePricePlaceholder(policy)} accessibilityLabel="Quote price" className="tabular-nums" />
            </View>
            <Button variant="secondary" onPress={addQuote} disabled={!sheet.canAddQuote}>
              <Text className="text-sm font-medium text-secondary-foreground">Add</Text>
            </Button>
          </View>
        </View>

        <View className="flex-row gap-2 px-1">
          <Info size={14} className="mt-0.5 shrink-0 text-muted-foreground" />
          <Text className="min-w-0 flex-1 text-xs text-muted-foreground">{INSURANCE_ADVICE_NOTE}</Text>
        </View>

        {policy.renews_on ? (
          <Button
            className="h-11 rounded-full"
            onPress={sheet.renew}
          >
            <Text className="text-sm font-medium text-primary-foreground">{renewButtonLabel(policy, api.home)}</Text>
          </Button>
        ) : null}
      </BottomSheetScrollView>
    </BottomSheet>
  );
}
