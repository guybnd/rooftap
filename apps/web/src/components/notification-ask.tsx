"use client";

// The one-time "Turn on notifications" ask after sign-in (core
// notification-ask.ts), the web twin of apps/mobile's
// components/notification-ask.tsx. On Home, after the welcome flow and What's
// new, a card says what pushes this home would get; Turn on shows the
// browser's prompt and subscribes this browser. Only where push can work
// (not an iPhone browser tab: the First week card covers Add to Home Screen).
import * as React from "react";
import { usePathname } from "next/navigation";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { Bell } from "@/components/ui/icons";
import { NOTIFY_ASK_COPY, getModule, getSection, useModulePicker, useNotificationAsk, type PushState } from "@homeup/core";
import { Button } from "@/components/ui/button";
import { LeadingTile } from "@/components/ui/leading-tile";
import { ListGroup, ListItem, ListItemContent, ListItemLeading, ListItemTitle } from "@/components/ui/list-item";
import { useDataCache } from "@/lib/data-cache";
import { sectionIcons } from "@/lib/section-icons";
import { enableWebPush, readWebPushState } from "@/lib/web-push";

// Lets Home paint and What's new rise first.
const SETTLE_MS = 1500;
const MICRO_LABEL = "text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground";

function ReasonRow({ module, title }: { module: string; title: string }) {
  const iconId = getSection(module)?.iconId ?? getModule(module)?.iconId;
  const Icon = (iconId && sectionIcons[iconId]) || Bell;
  return (
    <ListItem>
      <ListItemLeading>
        <LeadingTile sectionId={module} Icon={Icon} size="md" />
      </ListItemLeading>
      <ListItemContent>
        <ListItemTitle>{title}</ListItemTitle>
      </ListItemContent>
    </ListItem>
  );
}

export function NotificationAsk() {
  const pathname = usePathname();
  const { group, isOnline, isGroupOwner, pendingInvitations } = useDataCache();
  const picker = useModulePicker({ isOwner: isGroupOwner, pendingInvitations: pendingInvitations.length });
  const onHome = pathname === "/home";
  const [settled, setSettled] = React.useState(false);
  const [push, setPush] = React.useState<PushState>("unknown");

  React.useEffect(() => {
    if (!onHome || !group || picker.open) return;
    const t = setTimeout(() => setSettled(true), SETTLE_MS);
    return () => clearTimeout(t);
  }, [onHome, group, picker.open]);

  React.useEffect(() => {
    if (!settled) return;
    let live = true;
    void readWebPushState().then((s) => live && setPush(s));
    return () => {
      live = false;
    };
  }, [settled]);

  const ask = useNotificationAsk({
    ready: settled && onHome && !picker.open && isOnline,
    push,
    enable: enableWebPush,
  });

  return (
    <DialogPrimitive.Root open={ask.open} onOpenChange={(o) => !o && ask.later()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-[var(--motion-fast)] data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <DialogPrimitive.Popup className="fixed inset-x-0 bottom-0 z-50 flex max-h-[88svh] flex-col gap-4 overflow-y-auto rounded-t-[28px] bg-card p-5 pt-6 text-card-foreground shadow-xl outline-none transition-[transform,opacity] duration-[var(--motion-slow)] ease-[var(--motion-ease-out)] data-ending-style:translate-y-full data-starting-style:translate-y-full sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:border sm:border-border sm:data-ending-style:translate-y-[-48%] sm:data-ending-style:opacity-0 sm:data-starting-style:translate-y-[-48%] sm:data-starting-style:opacity-0">
          <div className="space-y-1">
            <div className={MICRO_LABEL}>{NOTIFY_ASK_COPY.label}</div>
            <DialogPrimitive.Title className="font-heading text-2xl font-bold tracking-[-0.02em]">
              {NOTIFY_ASK_COPY.title}
            </DialogPrimitive.Title>
            <DialogPrimitive.Description className="text-[15px] leading-relaxed text-foreground/85">
              {NOTIFY_ASK_COPY.body}
            </DialogPrimitive.Description>
          </div>
          <ListGroup>
            {ask.reasons.length > 0 ? (
              ask.reasons.map((r) => <ReasonRow key={r.module} module={r.module} title={r.title} />)
            ) : (
              <ReasonRow module="home" title={NOTIFY_ASK_COPY.fallbackReason} />
            )}
          </ListGroup>
          {ask.error && <p className="px-1 text-xs text-destructive">{ask.error}</p>}
          <div className="flex flex-col gap-2">
            <Button className="h-[50px] w-full rounded-2xl text-[15px]" onClick={() => void ask.turnOn()} disabled={ask.busy}>
              {ask.busy ? "Turning on…" : NOTIFY_ASK_COPY.turnOn}
            </Button>
            <Button variant="ghost" className="h-[50px] w-full rounded-2xl text-[15px]" onClick={ask.later} disabled={ask.busy}>
              {NOTIFY_ASK_COPY.notNow}
            </Button>
          </div>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
