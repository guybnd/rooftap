// The welcome flow on the phone (core first-run.ts and welcome-flow.ts, Guy's
// pick on 2026-12-06). Web twin: apps/web/src/components/module-picker.tsx.
// The owner of a household that has never chosen its tiles gets one
// full-screen flow: Home (name the household), Tiles (named cards with the
// starting sets on top), Where (the address Home's weather and bin night
// read), Invite (the household's link, QR code and the share sheet), then
// Ready with what to try first. Skip on every step, and Android back on the
// first, keep a real name and the ticked tiles. Saving the tiles writes a row
// per module, so the flow never comes back. Settings changes all of it later.
//
// An overlay above the stack and tab bar rather than a route or a Modal, so
// the toast host (mounted after it) still shows a failed save.
import { authGateway } from "@homeup/core";
import * as React from 'react';
import { BackHandler, Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { router, type Href } from 'expo-router';
import { Check, ChevronLeft, LocateFixed, Lock, Share2 } from 'lucide-react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Button,
  CardCode,
  Input,
  LeadingTile,
  ListGroup,
  ListItem,
  ListItemContent,
  ListItemTitle,
  ListItemTrailing,
  ScreenBackground,
  SegmentedControl,
  Text,
  haptics,
  toast,
  usePopSmallCard,
} from '@homeup/ui';
import {
  INVITE_COPY,
  MOTION_DURATIONS_MS,
  WELCOME_COPY,
  sampleHomeHref,
  useWelcomeFlow,
  type ModuleDef,
  type StartingSetId,
  type WelcomeGetJson,
} from '@homeup/core';
import { RooftapHero } from '@/components/brand/rooftap-mark';
import { useDataCache } from '@/lib/data-cache';
import { devicePosition } from '@/lib/device-position';
import { getCurrentSupabaseClient } from '@/lib/supabase-client';
import { getStoredServer } from '@/lib/server-config';
import { sectionIconFor, sectionIcons } from '@/lib/section-icons';

/** Short names on the set control; the full ones are in core STARTING_SETS. */
const SET_LABELS: Record<StartingSetId, string> = { everyday: 'Everyday', moving: 'Moving', everything: 'Everything' };

/** A GET to the household's server with the session's token, as geocode-api.ts does. */
const getJson: WelcomeGetJson = async (path) => {
  try {
    const server = await getStoredServer();
    if (!server) return null;
    const {
      data: { session },
    } = await authGateway.getSession(getCurrentSupabaseClient());
    const res = await fetch(`${server.origin}${path}`, {
      headers: session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {},
      signal: AbortSignal.timeout(15_000),
    });
    const json = (res.headers.get('content-type') ?? '').includes('json') ? await res.json().catch(() => undefined) : undefined;
    return { ok: res.ok, status: res.status, json };
  } catch {
    return null;
  }
};

/** The section whose tile a First week step wears on Ready. */
function stepSection(id: string): string {
  return id === 'dinner' ? 'meals' : id === 'bill' ? 'costs' : 'home';
}

function TileCard({ module: m, on, locked, onPress }: { module: ModuleDef; on: boolean; locked: boolean; onPress: () => void }) {
  const pop = usePopSmallCard(m.id, false);
  const Icon = sectionIcons[m.iconId];
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on, disabled: locked }}
      accessibilityLabel={`${m.label}. ${m.description}`}
      onPress={locked ? undefined : onPress}
      className="flex-1 gap-2 rounded-2xl border border-border bg-card p-3"
      style={[pop, { opacity: on ? 1 : 0.6 }]}
    >
      {Icon ? <LeadingTile sectionId={m.id} Icon={Icon} size="md" /> : null}
      <Text className="pr-6 font-heading text-title text-foreground" numberOfLines={1}>
        {m.label}
      </Text>
      <Text className="text-caption text-muted-foreground" numberOfLines={2}>
        {m.description}
      </Text>
      <View
        className={on ? 'absolute right-2.5 top-2.5 size-[22px] items-center justify-center rounded-[7px] border-2 border-foreground bg-primary' : 'absolute right-2.5 top-2.5 size-[22px] items-center justify-center rounded-[7px] border-2 border-foreground bg-card'}
      >
        {locked ? <Lock size={12} className="text-primary-foreground" /> : on ? <Check size={14} strokeWidth={3.5} className="text-primary-foreground" /> : null}
      </View>
    </Pressable>
  );
}

export function ModulePicker() {
  const insets = useSafeAreaInsets();
  const { group, isGroupOwner, currentUserId, pendingInvitations, memberProfiles, groupMembers, refresh } = useDataCache();
  const [origin, setOrigin] = React.useState<string | null>(null);
  React.useEffect(() => {
    getStoredServer().then((s) => setOrigin(s?.origin ?? null));
  }, []);
  const flow = useWelcomeFlow({
    supabase: group ? getCurrentSupabaseClient() : null,
    group,
    isOwner: isGroupOwner,
    pendingInvitations: pendingInvitations.length,
    userId: currentUserId,
    personName: currentUserId ? (memberProfiles[currentUserId]?.name ?? null) : null,
    memberCount: groupMembers.length,
    platform: 'phone',
    inviteOrigin: origin,
    getJson,
    locate: devicePosition,
    refresh: () => void refresh(),
    onError: (message) => toast.error(message),
  });
  const open = flow.open && !!group;
  const step = flow.step;

  // Android back goes back a step, skips on the first, and closes Ready.
  React.useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (step === 'ready') flow.finish();
      else if (flow.stepNumber > 1) flow.back();
      else void flow.skip();
      return true;
    });
    return () => sub.remove();
  });

  if (!open) return null;

  const share = async () => {
    if (!flow.inviteLink) return;
    haptics.select();
    const result = await Share.share({ message: INVITE_COPY.share(flow.homeName, flow.inviteLink) }).catch(() => null);
    if (result && result.action !== Share.dismissedAction) {
      flow.markShared();
      await flow.advance();
    }
  };

  const title =
    step === 'home'
      ? WELCOME_COPY.homeTitle(flow.personFirstName)
      : step === 'tiles'
        ? WELCOME_COPY.tilesTitle
        : step === 'where'
          ? WELCOME_COPY.whereTitle
          : step === 'invite'
            ? WELCOME_COPY.inviteTitle
            : WELCOME_COPY.readyTitle(flow.homeName);
  const lede =
    step === 'home'
      ? WELCOME_COPY.homeLede
      : step === 'tiles'
        ? WELCOME_COPY.tilesLede
        : step === 'where'
          ? WELCOME_COPY.whereLede
          : step === 'invite'
            ? WELCOME_COPY.inviteLede(flow.homeName)
            : WELCOME_COPY.readyLede;

  // Tiles two to a row.
  const rows: ModuleDef[][] = [];
  for (let i = 0; i < flow.offered.length; i += 2) rows.push(flow.offered.slice(i, i + 2));

  return (
    <Animated.View
      // Above the tab bar (z-30) and banners, under the toasts (z-50) and the splash.
      style={[StyleSheet.absoluteFill, { zIndex: 40 }]}
      entering={FadeIn.duration(MOTION_DURATIONS_MS.slow)}
      exiting={FadeOut.duration(MOTION_DURATIONS_MS.exit)}
      accessibilityViewIsModal
    >
      <ScreenBackground>
        <ScrollView
          className="flex-1"
          keyboardShouldPersistTaps="handled"
          contentContainerClassName="flex-grow gap-5 p-4"
          contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24 }}
        >
          {step !== 'ready' && (
            <View className="flex-row items-center gap-2">
              {flow.stepNumber > 1 ? (
                <Pressable accessibilityRole="button" accessibilityLabel={WELCOME_COPY.back} onPress={flow.back} hitSlop={8} className="size-9 items-center justify-center">
                  <ChevronLeft size={22} className="text-foreground" />
                </Pressable>
              ) : null}
              <View className="flex-1 flex-row gap-1.5" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                {Array.from({ length: flow.stepCount }, (_, i) => (
                  <View key={i} className={i < flow.stepNumber ? 'h-2 flex-1 rounded-full border-2 border-foreground bg-primary' : 'h-2 flex-1 rounded-full border-2 border-foreground bg-card'} />
                ))}
              </View>
              <Text className="text-caption tabular-nums text-muted-foreground">
                {flow.stepNumber} of {flow.stepCount}
              </Text>
              <Pressable accessibilityRole="button" onPress={() => void flow.skip()} hitSlop={8} className="min-h-[44px] justify-center px-2">
                <Text className="text-body font-semibold text-foreground">{WELCOME_COPY.skip}</Text>
              </Pressable>
            </View>
          )}

          {(step === 'home' || step === 'ready') && (
            <View className="items-center pt-2">
              <RooftapHero />
            </View>
          )}

          <View className="gap-1">
            <Text accessibilityRole="header" className="text-display font-semibold text-foreground">
              {title}
            </Text>
            <Text className="text-body text-muted-foreground">{lede}</Text>
          </View>

          {step === 'home' && (
            <View className="gap-1.5">
              <Text className="text-body font-medium text-foreground">{WELCOME_COPY.homeName}</Text>
              <Input
                className="h-12 rounded-xl px-4"
                value={flow.homeName}
                maxLength={60}
                onChangeText={flow.setHomeName}
                returnKeyType="next"
                onSubmitEditing={() => void flow.advance()}
                accessibilityLabel={WELCOME_COPY.homeName}
              />
            </View>
          )}

          {step === 'tiles' && (
            <>
              <SegmentedControl
                options={flow.sets.map((s) => ({ value: s.id, label: SET_LABELS[s.id] }))}
                value={flow.set ?? ('' as StartingSetId)}
                onChange={(id) => flow.chooseSet(id)}
              />
              <View className="gap-2.5">
                {rows.map((row) => (
                  <View key={row[0].id} className="flex-row gap-2.5">
                    {row.map((m) => {
                      const on = flow.chosen.has(m.id);
                      const locked = on && flow.lockedBy(m.id).length > 0;
                      return <TileCard key={m.id} module={m} on={on} locked={locked} onPress={() => flow.toggle(m.id, !on)} />;
                    })}
                    {row.length === 1 ? <View className="flex-1" /> : null}
                  </View>
                ))}
              </View>
            </>
          )}

          {step === 'where' && (
            <>
              <View className="gap-1.5">
                <Text className="text-body font-medium text-foreground">{WELCOME_COPY.whereField}</Text>
                <Input
                  className="h-12 rounded-xl px-4"
                  value={flow.address}
                  placeholder="12 Rose Street, Springfield"
                  autoComplete="street-address"
                  onChangeText={flow.setAddress}
                  returnKeyType="next"
                  onSubmitEditing={() => void flow.advance()}
                  accessibilityLabel={WELCOME_COPY.whereField}
                />
                {flow.addressNote ? <Text className="text-body text-destructive">{flow.addressNote}</Text> : null}
              </View>
              <ListGroup>
                <ListItem onPress={flow.locating ? undefined : () => void flow.useHere()} className="items-center">
                  <LeadingTile sectionId="home" Icon={LocateFixed} size="sm" />
                  <ListItemContent>
                    <ListItemTitle>{flow.locating ? 'Finding you...' : WELCOME_COPY.whereHere}</ListItemTitle>
                    <Text className="text-caption text-muted-foreground">{WELCOME_COPY.whereHereMeta}</Text>
                  </ListItemContent>
                </ListItem>
              </ListGroup>
            </>
          )}

          {step === 'invite' &&
            (flow.inviteLink ? (
              <>
                <View className="w-44 self-center">
                  <CardCode number={flow.inviteLink} format="qr" />
                </View>
                <ListGroup>
                  <ListItem className="items-center">
                    <ListItemContent>
                      <Text className="text-caption text-muted-foreground">Invite link</Text>
                      <Text selectable className="text-body font-semibold text-foreground" numberOfLines={1}>
                        {flow.inviteLink}
                      </Text>
                    </ListItemContent>
                  </ListItem>
                </ListGroup>
              </>
            ) : (
              <Text className="text-body text-muted-foreground">You can invite people from Settings, then Home, once you are in.</Text>
            ))}

          {step === 'ready' && flow.readySteps.length > 0 && (
            <ListGroup>
              {flow.readySteps.map((s) => (
                <ListItem
                  key={s.id}
                  className="items-center"
                  onPress={() => {
                    flow.finish();
                    if (s.href) router.push(s.href as Href);
                  }}
                >
                  <LeadingTile sectionId={stepSection(s.id)} Icon={sectionIconFor(stepSection(s.id))} size="sm" />
                  <ListItemContent>
                    <ListItemTitle>{s.title}</ListItemTitle>
                    <Text className="text-caption text-muted-foreground">{s.meta}</Text>
                  </ListItemContent>
                  <ListItemTrailing>
                    <Text className="text-body font-semibold text-foreground underline">{s.action}</Text>
                  </ListItemTrailing>
                </ListItem>
              ))}
            </ListGroup>
          )}

          {/* M1: the step's actions sit in the thumb zone, the primary first. */}
          <View className="mt-auto gap-2">
            {step === 'invite' && flow.inviteLink ? (
              <Button className="h-11 rounded-xl px-5" disabled={flow.busy} onPress={() => void share()}>
                <Share2 size={16} className="text-primary-foreground" />
                Share the link
              </Button>
            ) : (
              <Button
                className="h-11 rounded-xl px-5"
                disabled={flow.busy}
                onPress={() => (step === 'ready' ? flow.finish() : void flow.advance())}
              >
                {step === 'ready' ? WELCOME_COPY.open : step === 'tiles' ? `${WELCOME_COPY.next}, ${flow.chosen.size} tiles` : WELCOME_COPY.next}
              </Button>
            )}
            {step === 'home' && (
              <Button variant="ghost" className="h-11 rounded-xl px-5" onPress={() => void WebBrowser.openBrowserAsync(sampleHomeHref())}>
                Look around a sample home first
              </Button>
            )}
            {step === 'where' && (
              <Button variant="ghost" className="h-11 rounded-xl px-5" disabled={flow.busy} onPress={flow.pass}>
                {WELCOME_COPY.notNow}
              </Button>
            )}
            {step === 'invite' && flow.inviteLink && (
              <Button variant="ghost" className="h-11 rounded-xl px-5" disabled={flow.busy} onPress={() => void flow.advance()}>
                {WELCOME_COPY.inviteLater}
              </Button>
            )}
          </View>
        </ScrollView>
      </ScreenBackground>
    </Animated.View>
  );
}
