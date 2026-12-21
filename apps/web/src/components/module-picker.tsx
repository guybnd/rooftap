"use client";

// The welcome flow (core first-run.ts and welcome-flow.ts, Guy's pick on
// 2026-12-06). The owner of a household that has never chosen its tiles gets
// one full-page flow: Home (name the household), Tiles (named cards with the
// starting sets on top), Where (the address Home's weather and bin night
// read), Invite (the household's link and QR code), then Ready with what to
// try first. Skip on every step keeps a real name and the ticked tiles, and
// Escape does the same. Saving the tiles writes a row per module, so the flow
// never comes back. Settings changes all of it later. Phone twin:
// apps/mobile/src/components/module-picker.tsx.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { Check, ChevronLeft, CopyIcon, LocateFixed, Lock, Share2Icon } from "@/components/ui/icons";
import { toast } from "@/lib/toast";
import { createClient } from "@/lib/supabase/client";
import { useDataCache } from "@/lib/data-cache";
import { sectionIcons, sectionIconFor } from "@/lib/section-icons";
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LeadingTile } from "@/components/ui/leading-tile";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ListGroup, ListItem, ListItemContent, ListItemTitle, ListItemTrailing } from "@/components/ui/list-item";
import { CardCode } from "@/components/card-code";
import { RooftapHero } from "@/components/brand/rooftap-mark";
import {
  INVITE_COPY,
  WELCOME_COPY,
  sampleHomeHref,
  useWelcomeFlow,
  type ModuleDef,
  type StartingSetId,
  type WelcomeGetJson,
} from "@homeup/core";
import { api } from "@/lib/api-client";

function ModuleTile({ module: m, size }: { module: ModuleDef; size: "xs" | "sm" | "md" }) {
  const Icon = sectionIcons[m.iconId];
  return Icon ? <LeadingTile sectionId={m.id} Icon={Icon} size={size} /> : null;
}

const getJson: WelcomeGetJson = async (path) => {
  try {
    const res = await api.fetch(path, {}, { timeoutMs: 15_000 });
    const json = (res.headers.get("content-type") ?? "").includes("json") ? await res.json().catch(() => undefined) : undefined;
    return { ok: res.ok, status: res.status, json };
  } catch {
    return null;
  }
};

const locate = () =>
  new Promise<{ lat: number; lng: number } | null>((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 600_000 }
    );
  });

/** Short names on the set control; the full ones are in core STARTING_SETS. */
const SET_LABELS: Record<StartingSetId, string> = { everyday: "Everyday", moving: "Moving", everything: "Everything" };

export function ModulePicker() {
  const { group, isGroupOwner, currentUserId, pendingInvitations, memberProfiles, groupMembers, refresh } = useDataCache();
  const [origin, setOrigin] = useState<string | null>(null);
  useEffect(() => setOrigin(window.location.origin), []);
  // Focus lands on the page itself, not on Skip (a ring on a phone) or a field (a keyboard over the step).
  const popupRef = useRef<HTMLDivElement>(null);
  const flow = useWelcomeFlow({
    supabase: group ? createClient() : null,
    group,
    isOwner: isGroupOwner,
    pendingInvitations: pendingInvitations.length,
    userId: currentUserId,
    personName: currentUserId ? (memberProfiles[currentUserId]?.name ?? null) : null,
    memberCount: groupMembers.length,
    platform: "web",
    inviteOrigin: origin,
    getJson,
    locate,
    refresh: () => void refresh(),
    onError: (message) => toast.error(message),
  });

  const share = async () => {
    if (!flow.inviteLink) return;
    const text = INVITE_COPY.share(flow.homeName, flow.inviteLink);
    try {
      if (navigator.share) await navigator.share({ title: `Join ${flow.homeName}`, text });
      else {
        await navigator.clipboard.writeText(flow.inviteLink);
        toast.success("Link copied");
      }
      flow.markShared();
      await flow.advance();
    } catch {
      // The share sheet was closed: stay on the step.
    }
  };

  const copy = async () => {
    if (!flow.inviteLink) return;
    try {
      await navigator.clipboard.writeText(flow.inviteLink);
      flow.markShared();
      toast.success("Link copied");
    } catch {
      toast.error("Could not copy. Select the link and copy it.");
    }
  };

  const step = flow.step;
  const title =
    step === "home"
      ? WELCOME_COPY.homeTitle(flow.personFirstName)
      : step === "tiles"
        ? WELCOME_COPY.tilesTitle
        : step === "where"
          ? WELCOME_COPY.whereTitle
          : step === "invite"
            ? WELCOME_COPY.inviteTitle
            : WELCOME_COPY.readyTitle(flow.homeName);
  const lede =
    step === "home"
      ? WELCOME_COPY.homeLede
      : step === "tiles"
        ? WELCOME_COPY.tilesLede
        : step === "where"
          ? WELCOME_COPY.whereLede
          : step === "invite"
            ? WELCOME_COPY.inviteLede(flow.homeName)
            : WELCOME_COPY.readyLede;

  return (
    <DialogPrimitive.Root
      open={flow.open && !!group}
      onOpenChange={(next) => {
        if (next) return;
        if (step === "ready") flow.finish();
        else void flow.skip();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Popup ref={popupRef} initialFocus={popupRef} className="fixed inset-0 z-50 overflow-y-auto bg-background outline-none transition-opacity duration-[var(--motion-slow)] ease-[var(--motion-ease-out)] data-ending-style:opacity-0 data-starting-style:opacity-0">
          <div className="mx-auto flex min-h-full w-full max-w-lg flex-col gap-5 p-4 py-8 sm:p-8">
            {step !== "ready" && (
              <div className="flex items-center gap-2">
                {flow.stepNumber > 1 ? (
                  <button
                    type="button"
                    onClick={flow.back}
                    aria-label={WELCOME_COPY.back}
                    className="-ml-1 flex size-9 items-center justify-center rounded-full hover:bg-muted"
                  >
                    <ChevronLeft className="size-5" />
                  </button>
                ) : null}
                <div className="flex flex-1 gap-1.5" aria-hidden>
                  {Array.from({ length: flow.stepCount }, (_, i) => (
                    <span
                      key={i}
                      className={cn("h-2 flex-1 rounded-full border-2 border-foreground", i < flow.stepNumber ? "bg-primary" : "bg-card")}
                    />
                  ))}
                </div>
                <span className="text-sm tabular-nums text-muted-foreground">
                  {flow.stepNumber} of {flow.stepCount}
                </span>
                <button
                  type="button"
                  onClick={() => void flow.skip()}
                  className="rounded-lg px-2 py-1 text-sm font-semibold hover:bg-muted"
                >
                  {WELCOME_COPY.skip}
                </button>
              </div>
            )}

            {(step === "home" || step === "ready") && (
              <div className="flex justify-center pt-2">
                <RooftapHero />
              </div>
            )}

            <div className="space-y-1">
              <DialogPrimitive.Title className="font-heading text-2xl font-bold tracking-tight">{title}</DialogPrimitive.Title>
              <DialogPrimitive.Description className="text-sm text-muted-foreground">{lede}</DialogPrimitive.Description>
            </div>

            {step === "home" && (
              <label className="flex flex-col gap-1.5">
                <span className="text-sm font-medium">{WELCOME_COPY.homeName}</span>
                <Input
                  className="h-12 rounded-xl px-4"
                  value={flow.homeName}
                  maxLength={60}
                  autoComplete="off"
                  onChange={(e) => flow.setHomeName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void flow.advance();
                  }}
                />
              </label>
            )}

            {step === "tiles" && (
              <>
                <SegmentedControl
                  ariaLabel="Starting sets"
                  options={flow.sets.map((s) => ({ value: s.id, label: SET_LABELS[s.id] }))}
                  value={flow.set ?? ("" as StartingSetId)}
                  onChange={(id) => flow.chooseSet(id)}
                />
                <div className="grid grid-cols-2 gap-2.5" role="group" aria-label="Tiles">
                  {flow.offered.map((m) => {
                    const on = flow.chosen.has(m.id);
                    const usedBy = on ? flow.lockedBy(m.id) : [];
                    const locked = usedBy.length > 0;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        role="checkbox"
                        aria-checked={on}
                        aria-disabled={locked}
                        title={locked ? `${usedBy.map((d) => d.label).join(", ")} uses this` : undefined}
                        onClick={() => !locked && flow.toggle(m.id, !on)}
                        className={cn(
                          "relative flex flex-col items-start gap-2 overflow-hidden rounded-3xl border border-border/60 bg-card p-3 text-left shadow-[var(--card-shadow)] transition-opacity duration-[var(--motion-fast)]",
                          !on && "opacity-60"
                        )}
                      >
                        <ModuleTile module={m} size="md" />
                        <span className="pr-6 font-heading text-[15px] font-semibold leading-tight">{m.label}</span>
                        <span className="line-clamp-2 text-xs text-muted-foreground">{m.description}</span>
                        <span
                          aria-hidden
                          className={cn(
                            "absolute right-2.5 top-2.5 flex size-[22px] items-center justify-center rounded-[7px] border-2 border-foreground",
                            on ? "bg-primary text-primary-foreground" : "bg-card"
                          )}
                        >
                          {locked ? <Lock className="size-3" /> : on ? <Check className="size-3.5" strokeWidth={3.5} /> : null}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {step === "where" && (
              <>
                <label className="flex flex-col gap-1.5">
                  <span className="text-sm font-medium">{WELCOME_COPY.whereField}</span>
                  <Input
                    className="h-12 rounded-xl px-4"
                    value={flow.address}
                    placeholder="12 Rose Street, Springfield"
                    autoComplete="street-address"
                    aria-invalid={!!flow.addressNote}
                    onChange={(e) => flow.setAddress(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void flow.advance();
                    }}
                  />
                  {flow.addressNote && <span className="text-sm text-destructive">{flow.addressNote}</span>}
                </label>
                <ListGroup>
                  <ListItem asChild className="gap-3 p-3">
                    <button type="button" disabled={flow.locating} onClick={() => void flow.useHere()}>
                      <LeadingTile sectionId="home" Icon={LocateFixed} size="sm" />
                      <ListItemContent>
                        <ListItemTitle>{flow.locating ? "Finding you..." : WELCOME_COPY.whereHere}</ListItemTitle>
                        <span className="text-xs text-muted-foreground">{WELCOME_COPY.whereHereMeta}</span>
                      </ListItemContent>
                    </button>
                  </ListItem>
                </ListGroup>
              </>
            )}

            {step === "invite" && (
              <>
                {flow.inviteLink ? (
                  <>
                    <div className="mx-auto w-44">
                      <CardCode number={flow.inviteLink} format="qr" />
                    </div>
                    <ListGroup>
                      <ListItem className="gap-3 p-3">
                        <ListItemContent>
                          <span className="text-xs text-muted-foreground">Invite link</span>
                          <span className="select-all truncate text-sm font-semibold">{flow.inviteLink}</span>
                        </ListItemContent>
                        <ListItemTrailing>
                          <Button variant="ghost" size="sm" onClick={() => void copy()} aria-label="Copy link">
                            <CopyIcon className="size-4" />
                            Copy
                          </Button>
                        </ListItemTrailing>
                      </ListItem>
                    </ListGroup>
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">You can invite people from Settings, then Home, once you are in.</p>
                )}
              </>
            )}

            {step === "ready" && flow.readySteps.length > 0 && (
              <ListGroup aria-label="Try first">
                {flow.readySteps.map((s) => (
                  <ListItem key={s.id} asChild className="gap-3 p-3">
                    <Link href={s.href ?? "/home"} onClick={flow.finish}>
                      <LeadingTile sectionId={stepSection(s.id)} Icon={sectionIconFor(stepSection(s.id))} size="sm" />
                      <ListItemContent>
                        <ListItemTitle>{s.title}</ListItemTitle>
                        <span className="text-xs text-muted-foreground">{s.meta}</span>
                      </ListItemContent>
                      <ListItemTrailing>
                        <span className="text-sm font-semibold underline underline-offset-4">{s.action}</span>
                      </ListItemTrailing>
                    </Link>
                  </ListItem>
                ))}
              </ListGroup>
            )}

            {/* M1: the step's actions sit at the bottom, the primary first. */}
            <div className="mt-auto flex flex-col gap-2">
              {step === "invite" && flow.inviteLink ? (
                <Button className="h-11 rounded-xl px-5" onClick={() => void share()} disabled={flow.busy}>
                  <Share2Icon className="size-4" />
                  Share the link
                </Button>
              ) : (
                <Button
                  className="h-11 rounded-xl px-5"
                  disabled={flow.busy}
                  onClick={() => (step === "ready" ? flow.finish() : void flow.advance())}
                >
                  {step === "ready"
                    ? WELCOME_COPY.open
                    : step === "tiles"
                      ? `${WELCOME_COPY.next}, ${flow.chosen.size} tiles`
                      : WELCOME_COPY.next}
                </Button>
              )}
              {step === "home" && (
                // The flow only opens on the client, once the household's tiles have loaded.
                <a href={sampleHomeHref(origin ? window.location.href : null)} className={cn(buttonVariants({ variant: "ghost" }), "h-11 rounded-xl px-5")}>
                  Look around a sample home first
                </a>
              )}
              {step === "where" && (
                <Button variant="ghost" className="h-11 rounded-xl px-5" disabled={flow.busy} onClick={flow.pass}>
                  {WELCOME_COPY.notNow}
                </Button>
              )}
              {step === "invite" && flow.inviteLink && (
                <Button variant="ghost" className="h-11 rounded-xl px-5" disabled={flow.busy} onClick={() => void flow.advance()}>
                  {WELCOME_COPY.inviteLater}
                </Button>
              )}
            </div>
          </div>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** The section whose tile a First week step wears on Ready. */
function stepSection(id: string): string {
  return id === "dinner" ? "meals" : id === "bill" ? "costs" : "home";
}
