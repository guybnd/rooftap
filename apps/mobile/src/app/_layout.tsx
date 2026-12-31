// HOUP-68: replaces the create-expo-app starter shell (the old `AppTabs` +
// its expo-router `ThemeProvider`/DarkTheme-DefaultTheme). Root native-stack
// (Expo Router's `Stack` is react-native-screens-backed — this is what gives
// descend/back + edge back-swipe transitions "for free") with a persistent
// `PrimaryTabBar` sibling below it, exactly like the web layout renders
// `SectionTabBar` as a fixed bar alongside routed content rather than as part
// of a tab navigator. `AnimatedSplashOverlay` is kept as-is (unrelated to nav)
// — it owns the `SplashScreen.hideAsync()` call below.
import { AssistantAnswers } from '@/features/assistant/assistant-answers';
import { AssistantChatPopup } from '@/features/assistant/chat-popup';
import '@/global.css';
// HOUP-86: registers apps/mobile's StoreEnvironment (expo-sqlite persist,
// NetInfo/AppState online+reconnect detection) before any Legend-State store
// is used. Side-effect import only — see src/lib/legend/environment.ts.
import '@/lib/legend/environment';
import '@/lib/use-save-settings';
// Where documents-store files live (R2 or Supabase), .docs/r2-storage.md.
import '@/lib/document-storage-env';
import '@/lib/haptics-pref';
// HOUP-915: before any animated view mounts, in the app only (not in widget or notification tasks).
import '@/lib/reanimated-settled';
import '@/lib/device/sound-player';
// Keeps the memory reading from the last time the app went to the background (Settings > About > Memory).
import '@/lib/memory-reading';
// Each weight from its own subpath: a family's bare import requires every
// weight's .ttf, and Metro bundles them all (fonts-subpath-guard.test.ts).
import { BricolageGrotesque_600SemiBold } from '@expo-google-fonts/bricolage-grotesque/600SemiBold';
import { BricolageGrotesque_700Bold } from '@expo-google-fonts/bricolage-grotesque/700Bold';
import { BricolageGrotesque_800ExtraBold } from '@expo-google-fonts/bricolage-grotesque/800ExtraBold';
import { Fraunces_700Bold } from '@expo-google-fonts/fraunces/700Bold';
import { useEffect, useLayoutEffect } from 'react';
import { Fredoka_700Bold } from '@expo-google-fonts/fredoka/700Bold';
import { ArchivoBlack_400Regular } from '@expo-google-fonts/archivo-black/400Regular';
import { ShantellSans_700Bold } from '@expo-google-fonts/shantell-sans/700Bold';
import { ShantellSans_800ExtraBold } from '@expo-google-fonts/shantell-sans/800ExtraBold';
import { Geist_500Medium } from '@expo-google-fonts/geist/500Medium';
import { Geist_600SemiBold } from '@expo-google-fonts/geist/600SemiBold';
import { Geist_700Bold } from '@expo-google-fonts/geist/700Bold';
import { GeistMono_600SemiBold } from '@expo-google-fonts/geist-mono/600SemiBold';
import { usePathname } from 'expo-router';
import { useSendKeptCrashes } from '@/lib/crash-reports';
import { RouteNow, useRouteSelect } from '@/lib/route-now';
import { RootStack } from '@/components/nav/root-stack';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import type { GestureResponderEvent } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { clearPopGrowSource, DialogHost, CarryAside, CarryHost, HoldTrayHost, PopLiftHost, PopStage, ToastHost, toast } from '@homeup/ui';
// Core's hooks say things to the person through this app's toast (core app-toast.ts).
import '@/lib/app-toast-door';
import '@/lib/feel-door';
import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { noteTouch } from '@/components/nav/tab-warmup';
import { CaptureProvider } from '@/components/capture/capture-context';
import { CaptureSheet } from '@/components/capture/capture-sheet';
import { DataErrorBanner } from '@/components/data-error-banner';
import { ModulePicker } from '@/components/module-picker';
import { PrimaryTabBar } from '@/components/nav/primary-tab-bar';
import { OfflineBanner } from '@/components/offline-banner';
import { ShareIntentHandler } from '@/components/share-intent-handler';
import { WhatsNewSheet } from '@/components/whats-new/whats-new-sheet';
import { NotificationAsk } from '@/components/notification-ask';
import { DataCacheProvider, useDataCache } from '@/lib/data-cache';
import { useActivityOn, useModules, usePhoneHealthSync, useStartSyncedStores } from '@homeup/core';
import { CookedMealSheet } from '@/features/cook/cooked-meal-sheet';
import { phoneHealth } from '@/lib/device/phone-health';
import { CommentsSheetHost } from '@/components/comments/comments-sheet-host';
import { PRE_AUTH_ROUTES } from '@/lib/pre-auth-routes';
import { AppThemeProvider } from '@/lib/theme-context';
import { useAuthAutoRefresh } from '@/lib/use-auth-auto-refresh';
import { useAuthGuard } from '@/lib/use-auth-guard';
import { useModuleRouteGuard } from '@/lib/use-module-route-guard';
import { usePushNotificationRouting } from '@/lib/use-push-notification-routing';
import { CookAlarms } from '@/features/cook/cook-alarms';
import { CookHeadsHost } from '@/features/cook/cook-heads-host';
import { useUpdateToasts } from '@/lib/use-update-toasts';
import { useWidgetSync } from '@/widgets/use-widget-sync';
import { usePhonePortraitLock } from '@/lib/device/portrait-lock';
import { BootMark, markBoot } from '@/lib/boot-timeline';
import { prefetchBootGate } from '@/lib/boot-gate';
import { warmHomeWhenSignedIn } from '@/lib/boot-warm';

SplashScreen.preventAutoHideAsync();
// The sign-in gate's SecureStore reads run while the fonts load (lib/boot-gate.ts).
prefetchBootGate();
// Startup timeline: every module this layout imports has run by now.
markBoot('codeLoaded');

// Approximate visible height of PrimaryTabBar's own content (icon row + label,
// excluding the safe-area inset it separately pads for) — ToastHost adds the
// safe-area inset itself, so this only needs to clear the tab bar's chrome.
const TAB_BAR_CONTENT_HEIGHT = 58;

// HOUP-106: pushes the Android home-screen widget's snapshot from the live
// householdTasks$ store whenever it changes while the app is foregrounded.
// Mounted here (not per-screen) so it stays alive across the whole app, not
// just the /tasks screen.
function WidgetSync() {
  useWidgetSync();
  return null;
}

// "Update ready" / "App updated" OTA toasts (see use-update-toasts.ts).
// Mounted inside the tree, after fonts load, so ToastHost is already up.
function UpdateToasts() {
  useUpdateToasts();
  return null;
}

// Changes made offline go out once the app is open, without opening their page first.
function UnsentChanges() {
  const { group } = useDataCache();
  useStartSyncedStores(group?.id, true);
  return null;
}

// Workouts, steps and sleep from the phone's health store, for a person who turned them on in Settings > Health.
function PhoneHealthSync() {
  const { group, currentUserId, userSettings } = useDataCache();
  const modules = useModules();
  const on = useActivityOn(userSettings) && modules.isEnabled('health') && modules.server('health.phone');
  usePhoneHealthSync({ phone: phoneHealth, groupId: on ? group?.id : undefined, currentUserId });
  return null;
}

// Modules (.docs/modules.md): leaves any screen of a switched-off module.
function ModuleRouteGuard() {
  useModuleRouteGuard();
  return null;
}

// HOUP-69: the picker/login screens are pre-auth — no section content
// exists yet to navigate to, so the persistent tab bar hides on them
// (mirrors the web app's own (auth) route group rendering full-bleed, no
// SectionTabBar).
// Through route-now (lib/route-now.ts): its callers (and so the tab bar, the
// cook heads and the toasts under them) render again only when the answer
// changes, not on every page change. RouteNow renders first and sets the path.
function showsTabBar(path: string | null): boolean {
  return path === null || !PRE_AUTH_ROUTES.includes(path);
}
function useShowTabBar(): boolean {
  return useRouteSelect(showsTabBar);
}

// Pop round 2 "open": a row tap that went to another page noted its sticker for a sheet; a sheet opened on
// the new page must not grow out of it.
function PopGrowNoteReset() {
  const path = usePathname();
  useLayoutEffect(() => clearPopGrowSource(), [path]);
  return null;
}

function RouteTabBar() {
  // It steps aside while a file is carried to the dock of folders (HOUP-1129).
  return useShowTabBar() ? (
    <CarryAside>
      <PrimaryTabBar />
    </CarryAside>
  ) : null;
}

// Recipes v2 R3: cooking heads float over every signed-in screen.
function RouteCookHeads() {
  const shown = useShowTabBar();
  return shown ? <CookHeadsHost bottomInset={TAB_BAR_CONTENT_HEIGHT} /> : null;
}

function RouteToastHost() {
  return <ToastHost bottomOffset={useShowTabBar() ? TAB_BAR_CONTENT_HEIGHT : 0} />;
}

// Hooks that follow the route live in their own leaf, not in RootLayout:
// a pathname read up there re-rendered the whole shell (sheets, chat pop-up,
// picker, banners) in the same commit as every tab tap, ahead of the slide.
function RootEffects() {
  useAuthAutoRefresh();
  useAuthGuard();
  usePushNotificationRouting();
  useSendKeptCrashes();
  return null;
}

export default function RootLayout() {
  // Phones stay upright; tablets and open foldables turn (lib/device/portrait-lock.ts).
  usePhonePortraitLock();
  // HOUP-170: Hearth's native type foundation — Bricolage Grotesque (heading),
  // Geist (sans), Geist Mono (mono),
  // Fredoka and Fraunces (the Hero number, Sorbet and Lavender only).
  // Blocks the splash (already held by preventAutoHideAsync() above) until
  // these are registered, so no surface flashes stock Roboto for a frame.
  //
  // HOUP-298: one static cut per TYPE_SCALE step (tailwind-preset.js) since
  // native can't vary a single font's weight — 600SemiBold/700Bold/500Medium
  // as needed per step, not just the default family weight.
  const [fontsLoaded, fontError] = useFonts({
    BricolageGrotesque_600SemiBold,
    BricolageGrotesque_700Bold,
    // Hearth v2: the `hero` type step (tailwind-preset.js).
    BricolageGrotesque_800ExtraBold,
    Geist_500Medium,
    Geist_600SemiBold,
    Geist_700Bold,
    GeistMono_600SemiBold,
    Fraunces_700Bold,
    Fredoka_700Bold,
    // Marker sketch's headings and Hero number (theme-vars.ts).
    ShantellSans_700Bold,
    ShantellSans_800ExtraBold,
    // Pop's big number, headings and labels (theme-vars.ts), the default by day.
    ArchivoBlack_400Regular,
  });
  // Home's code runs while the fonts load, on a start that goes to Home (lib/boot-warm.ts). After useFonts, so the fonts start loading first.
  useEffect(() => warmHomeWhenSignedIn(), []);

  return (
    <>
      {/* First and always mounted, so the guards run while fonts load too. */}
      <RootEffects />
      {fontsLoaded || fontError ? (
        <>
          <BootMark name="fontsReady" />
          <AppShell />
        </>
      ) : null}
    </>
  );
}

// The tab warm-up waits while a finger is on the screen (HOUP-716). Bubbled touches only: nothing is captured.
// A cancel (a scroll or a gesture took the touch over) keeps the finger down: no end event follows it.
const touchDown = (e: GestureResponderEvent) => noteTouch(e.nativeEvent.touches.length > 0);
const touchUp = (e: GestureResponderEvent) => noteTouch(e.nativeEvent.touches.length > 0);
const touchCancel = () => noteTouch(true);

// Renders once per launch (no props, no route hooks); route-driven pieces
// are leaves (RouteTabBar, RouteToastHost) so a navigation re-renders only them.
function AppShell() {
  return (
    <GestureHandlerRootView
      style={{ flex: 1 }}
      onTouchStart={touchDown}
      onTouchEnd={touchUp}
      onTouchCancel={touchCancel}
    >
      {/* HOUP-274: a single root-level KeyboardProvider observes the keyboard
          inside every window, including a BottomSheet's own Modal Dialog
          window (Android Modal support since keyboard-controller v1.13.0) —
          no per-Modal nesting needed, unlike GestureHandlerRootView above.
          statusBarTranslucent matches BottomSheet's Modal `statusBarTranslucent`
          prop (bottom-sheet.tsx) so the Android keyboard-height measurement
          doesn't double-count the status bar. */}
      <KeyboardProvider statusBarTranslucent>
        <SafeAreaProvider>
          <AppThemeProvider>
            <DataCacheProvider>
              <CaptureProvider>
                {/* The one path reader for the hosts below and crash reports (lib/route-now.ts): first, so it is set before they read it. */}
                <RouteNow />
                <WidgetSync />
                <UpdateToasts />
                <UnsentChanges />
                <PhoneHealthSync />
                <CookedMealSheet />
                <AssistantAnswers />
                <CookAlarms />
                <ModuleRouteGuard />
                <ShareIntentHandler />
                <AnimatedSplashOverlay />
                <OfflineBanner />
                <DataErrorBanner />
                {/* Section roots live one level down in the (tabs) group
                    (src/app/(tabs)/_layout.tsx); detail screens push here. */}
                {/* Pop: the pages and the tab bar shrink a little behind a sheet that grows out of a sticker (round 2 "open"). */}
                <PopStage>
                  <RootStack />
                  <RouteTabBar />
                </PopStage>
                <PopGrowNoteReset />
                <RouteCookHeads />
                <CaptureSheet />
                {/* One comments sheet over any list (row comments, peek A). */}
                <CommentsSheetHost />
                {/* The pop-up chat that grows out of the + (features/assistant/chat-popup.tsx). */}
                <AssistantChatPopup />
                {/* First-run module picker for a new household's owner
                    (.docs/modules.md): above the tab bar, under the toasts. */}
                <ModulePicker />
                {/* What's new since this device last looked (whats-new/README.md):
                    on Home, after the picker, under the toasts. */}
                <WhatsNewSheet />
                {/* Turn on notifications, once per phone, after the welcome
                    flow and What's new (core notification-ask.ts). */}
                <NotificationAsk />
                {/* Pop: a held row is drawn here, above the whole app, while it is lifted. */}
                <PopLiftHost />
                {/* Graphite: a held row lifts into the tray (HOUP-730). */}
                <HoldTrayHost />
                {/* Documents: a file in hand, the dock of folders and the way in (HOUP-1129, HOUP-1130). */}
                <CarryHost />
                <RouteToastHost />
                <DialogHost />
              </CaptureProvider>
            </DataCacheProvider>
          </AppThemeProvider>
        </SafeAreaProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}

// HOUP-138: expo-router's per-route ErrorBoundary convention — exporting
// this from the ROOT layout means it's the outermost boundary in the tree,
// catching any render throw that no closer (per-route) boundary handles.
// The (tabs) group layout doesn't export one, so this is still the app's
// only boundary.
export { ErrorBoundary } from '@/components/error-fallback';
