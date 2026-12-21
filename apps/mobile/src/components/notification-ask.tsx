// The one-time "Turn on notifications" ask after sign-in (core
// notification-ask.ts). New people never found the switch in Settings, so
// they missed every push. On Home, after the welcome flow and What's new, a
// sheet says what pushes this home would get; Turn on shows the OS prompt
// and registers this phone. Not now asks once more a few days later.
import * as React from 'react';
import { View } from 'react-native';
import { Bell } from '@homeup/ui/src/icons';
import {
  BottomSheet,
  Button,
  LeadingTile,
  ListGroup,
  ListItem,
  ListItemContent,
  ListItemTitle,
  SectionProvider,
  Text,
  haptics,
} from '@homeup/ui';
import {
  NOTIFY_ASK_COPY,
  getModule,
  getSection,
  useModulePicker,
  useNotificationAsk,
  type PushState,
} from '@homeup/core';
import { isHomePath, useRouteSelect } from '@/lib/route-now';
import { useDataCache } from '@/lib/data-cache';
import { sectionIcons } from '@/lib/section-icons';
import { enablePush, readPushState } from '@/lib/push-registration';

// Lets Home paint and What's new rise first.
const SETTLE_MS = 1500;

function ReasonRow({ module, title }: { module: string; title: string }) {
  const iconId = getSection(module)?.iconId ?? getModule(module)?.iconId;
  const Icon = (iconId && sectionIcons[iconId]) || Bell;
  return (
    <SectionProvider sectionId={module}>
      <ListItem className="items-center gap-3">
        <LeadingTile sectionId={module} Icon={Icon} size="md" />
        <ListItemContent>
          <ListItemTitle>{title}</ListItemTitle>
        </ListItemContent>
      </ListItem>
    </SectionProvider>
  );
}

export function NotificationAsk() {
  const { group, isOnline, isGroupOwner, pendingInvitations } = useDataCache();
  const picker = useModulePicker({ isOwner: isGroupOwner, pendingInvitations: pendingInvitations.length });
  // Renders again only when Home comes or goes, not on every page change (lib/route-now.ts).
  const onHome = useRouteSelect(isHomePath);
  const [settled, setSettled] = React.useState(false);
  const [push, setPush] = React.useState<PushState>('unknown');

  React.useEffect(() => {
    if (!onHome || !group || picker.open) return;
    const t = setTimeout(() => setSettled(true), SETTLE_MS);
    return () => clearTimeout(t);
  }, [onHome, group, picker.open]);

  React.useEffect(() => {
    if (!settled) return;
    let live = true;
    void readPushState().then((s) => live && setPush(s));
    return () => {
      live = false;
    };
  }, [settled]);

  const ask = useNotificationAsk({
    ready: settled && onHome && !picker.open && isOnline,
    push,
    enable: enablePush,
  });

  if (!ask.open) return null;

  const turnOn = () => {
    haptics.select();
    void ask.turnOn();
  };

  return (
    <BottomSheet open onOpenChange={(o) => !o && ask.later()} className="pb-4">
      <View className="gap-4 px-5 pb-2">
        <View className="gap-1">
          <Text className="text-micro-label uppercase text-muted-foreground">{NOTIFY_ASK_COPY.label}</Text>
          <Text accessibilityRole="header" className="text-display text-foreground">
            {NOTIFY_ASK_COPY.title}
          </Text>
          <Text className="text-body leading-relaxed text-foreground/85">{NOTIFY_ASK_COPY.body}</Text>
        </View>
        <ListGroup>
          {ask.reasons.length > 0 ? (
            ask.reasons.map((r) => <ReasonRow key={r.module} module={r.module} title={r.title} />)
          ) : (
            <ReasonRow module="home" title={NOTIFY_ASK_COPY.fallbackReason} />
          )}
        </ListGroup>
        {ask.error && <Text className="px-1 text-caption text-destructive">{ask.error}</Text>}
        <View className="gap-2">
          <Button size="lg" className="h-[50px] rounded-2xl" onPress={turnOn} disabled={ask.busy}>
            {ask.busy ? 'Turning on…' : NOTIFY_ASK_COPY.turnOn}
          </Button>
          <Button size="lg" variant="ghost" className="h-[50px] rounded-2xl" onPress={ask.later} disabled={ask.busy}>
            {NOTIFY_ASK_COPY.notNow}
          </Button>
        </View>
      </View>
    </BottomSheet>
  );
}
