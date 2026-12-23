"use client";

// What's new (whats-new/README.md), the web twin of apps/mobile's
// components/whats-new: on Home, everything this browser hasn't seen shows
// once, spotlight cards for big launches first, then the list (a bottom sheet
// on a phone, a centred card on a wide screen). Settings > What's new keeps
// the full history. Seen state is per browser (localStorage, via core).
import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { ChevronDown, ChevronRight, Sparkles } from "@/components/ui/icons";
import {
  changesLabel,
  fixesLabel,
  historyRows,
  showMoreChangesLabel,
  useWhatsNewHistory,
  whatsNewHeadline,
  type WhatsNewEntry,
  type WhatsNewGroupsProps,
  type WhatsNewSpotlight,
  useWhatsNewGroups,
  useWhatsNewLaunch,
  useWhatsNewRelease,
  whatsNewTile,
  whatsNewActionLabel,
  moreChangesLabel,
} from "@homeup/core";
import { Button } from "@/components/ui/button";
import { LeadingTile } from "@/components/ui/leading-tile";
import { ListGroup, ListItem, ListItemContent, ListItemLeading, ListItemMeta, ListItemTitle, ListItemTrailing } from "@/components/ui/list-item";
import { ShowMoreRow } from "@/components/ui/show-more-row";
import { SectionGlow } from "@/components/ui/section-glow";
import { SettingsPanel } from "@/components/settings-panel";
import { useDataCache } from "@/lib/data-cache";
import { sectionIcons } from "@/lib/section-icons";

const HISTORY_HREF = "/settings/whats-new";
const MICRO_LABEL = "px-1 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground";
// Hearth's inset level: a darker fill, no border, inside the sheet.
const INSET_GROUP = "rounded-[20px] bg-muted";

function tileFor(entry: WhatsNewEntry) {
  const { sectionId, iconId, label } = whatsNewTile(entry);
  return { sectionId, Icon: (iconId && sectionIcons[iconId]) || Sparkles, label };
}

function WhatsNewRow({ entry, onOpen }: { entry: WhatsNewEntry; onOpen?: (link: string) => void }) {
  const { sectionId, Icon } = tileFor(entry);
  const link = onOpen && entry.link;
  const body = (
    <>
      <ListItemLeading>
        <LeadingTile sectionId={sectionId} Icon={Icon} size="md" />
      </ListItemLeading>
      <ListItemContent>
        <ListItemTitle>{entry.title}</ListItemTitle>
        <ListItemMeta>{entry.body}</ListItemMeta>
      </ListItemContent>
      {link && (
        <ListItemTrailing>
          <span className="text-xs font-semibold text-primary">{whatsNewActionLabel(entry)}</span>
        </ListItemTrailing>
      )}
    </>
  );
  if (!link) return <ListItem>{body}</ListItem>;
  return (
    <ListItem asChild>
      <button type="button" onClick={() => onOpen(link)} className="w-full cursor-pointer text-left">
        {body}
      </button>
    </ListItem>
  );
}

function FixesRow({ fixes }: { fixes: WhatsNewEntry[] }) {
  const [open, setOpen] = React.useState(false);
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-12 w-full items-center justify-between px-3.5 py-3 text-xs text-muted-foreground"
      >
        {fixesLabel(fixes.length)}
        <Chevron className="size-4" />
      </button>
      {open && (
        <ul className="space-y-2 px-3.5 pb-3 text-xs text-muted-foreground">
          {fixes.map((f) => (
            <li key={f.id}>
              {f.title}. {f.body}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** An open release's rows. In the history (`cut`) it shows the newest few and a "Show N more" row (core historyRows). */
function OpenGroup({ entries, onOpen, cut }: { entries: readonly WhatsNewEntry[]; onOpen?: (link: string) => void; cut: boolean }) {
  const { shown, hidden, showMore } = useWhatsNewRelease(entries, cut);
  return (
    <ListGroup cap={false} bordered={false} className={INSET_GROUP}>
      {shown.map((e) => (
        <WhatsNewRow key={e.id} entry={e} onOpen={onOpen} />
      ))}
      {hidden > 0 && <ShowMoreRow label={showMoreChangesLabel(hidden)} onPress={showMore} />}
    </ListGroup>
  );
}

function WhatsNewGroups(props: WhatsNewGroupsProps) {
  const { view, onOpen, onMore, collapsible } = props;
  const { groups, headers, footer } = useWhatsNewGroups(props);
  return (
    <div className="space-y-4">
      {groups.map(({ key, label, open, toggle, entries }) => {
        const Chevron = open ? ChevronDown : ChevronRight;
        return (
          <div key={key}>
            {collapsible ? (
              <button
                type="button"
                aria-expanded={open}
                onClick={toggle}
                className={`${MICRO_LABEL} flex min-h-11 w-full cursor-pointer items-center gap-1.5 pb-1.5 text-left hover:text-foreground`}
              >
                <Chevron className="size-3.5 shrink-0" />
                <span className="flex-1">{label}</span>
                <span className="font-medium normal-case tracking-normal tabular-nums">{changesLabel(entries.length)}</span>
              </button>
            ) : (
              headers && <div className={MICRO_LABEL}>{label}</div>
            )}
            {open && <OpenGroup entries={entries} onOpen={onOpen} cut={!!collapsible} />}
          </div>
        );
      })}
      {footer && (
        <ListGroup bordered={false} className={INSET_GROUP}>
          {view.moreCount > 0 && (
            <ListItem asChild>
              <button type="button" onClick={onMore} className="w-full cursor-pointer text-left">
                <ListItemContent>
                  <ListItemTitle>{moreChangesLabel(view.moreCount)}</ListItemTitle>
                </ListItemContent>
                <ListItemTrailing>
                  <ChevronRight className="size-4 text-muted-foreground" />
                </ListItemTrailing>
              </button>
            </ListItem>
          )}
          {view.fixes.length > 0 && <FixesRow fixes={view.fixes} />}
        </ListGroup>
      )}
    </div>
  );
}

function Spotlight({ entry, index, count, onNext, onSkip, onTry }: WhatsNewSpotlight) {
  const { sectionId, Icon, label } = tileFor(entry);
  return (
    <div className="relative isolate flex min-h-full flex-col">
      <SectionGlow sectionId={sectionId} />
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 p-5 py-8 sm:py-14">
        <div className="flex items-center justify-between">
          <span className={MICRO_LABEL.replace("px-1 pb-1.5 ", "")}>
            What&apos;s new{count > 1 ? ` · ${index + 1} of ${count}` : ""}
          </span>
          <button type="button" onClick={onSkip} className="text-sm font-semibold text-muted-foreground hover:text-foreground">
            Skip
          </button>
        </div>
        {/* Hearth §13.13: on the ground under the module's glow, no card; the
            way in is a "Show me" row, not a second button. */}
        <div className="flex flex-1 flex-col justify-center gap-3.5 px-1">
          <LeadingTile sectionId={sectionId} Icon={Icon} size="xl" />
          {label && <span className={MICRO_LABEL.replace("px-1 pb-1.5 ", "")}>New in {label}</span>}
          <DialogPrimitive.Title className="font-heading text-2xl font-bold tracking-[-0.02em] text-foreground">
            {entry.title}
          </DialogPrimitive.Title>
          <DialogPrimitive.Description className="text-sm leading-relaxed text-foreground/85">{entry.body}</DialogPrimitive.Description>
          {onTry && (
            <ListGroup className="mt-3">
              <ListItem asChild>
                <button type="button" onClick={onTry} className="w-full items-center text-left hover:bg-muted/60">
                  <ListItemLeading className="mt-0">
                    <LeadingTile sectionId={sectionId} Icon={Icon} size="md" />
                  </ListItemLeading>
                  <ListItemContent>
                    <ListItemTitle>Show me</ListItemTitle>
                    {label && (
                      <ListItemMeta>
                        <span className="text-xs text-muted-foreground">Opens {label}</span>
                      </ListItemMeta>
                    )}
                  </ListItemContent>
                  <ListItemTrailing className="mt-0">
                    <ChevronRight className="size-4 text-muted-foreground" />
                  </ListItemTrailing>
                </button>
              </ListItem>
            </ListGroup>
          )}
        </div>
        {count > 1 && (
          <div aria-hidden className="flex items-center justify-center gap-1.5">
            {Array.from({ length: count }, (_, i) => (
              <span key={i} className={i === index ? "h-1.5 w-[18px] rounded-full bg-primary" : "size-1.5 rounded-full bg-border"} />
            ))}
          </div>
        )}
        <div className="flex gap-2.5">
          <Button className="h-[50px] flex-1 rounded-2xl text-[15px]" onClick={onNext}>
            {index === count - 1 ? "Done" : "Next"}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function WhatsNewDialog() {
  const router = useRouter();
  const pathname = usePathname();
  const { group, userSettings, isGroupOwner, pendingInvitations } = useDataCache();
  const { open, view, dismiss, spotlight, leave } = useWhatsNewLaunch({
    platform: "web",
    hidden: userSettings?.hidden_sections,
    onHome: pathname === "/home" && !!group,
    isOwner: isGroupOwner,
    pendingInvitations: pendingInvitations.length,
    go: (href) => router.push(href),
  });
  if (!view) return null;

  return (
    <DialogPrimitive.Root open={open} onOpenChange={(o) => !o && dismiss()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-[var(--motion-fast)] data-ending-style:opacity-0 data-starting-style:opacity-0" />
        {spotlight ? (
          <DialogPrimitive.Popup className="fixed inset-0 z-50 overflow-y-auto bg-background outline-none transition-opacity duration-[var(--motion-slow)] ease-[var(--motion-ease-out)] data-ending-style:opacity-0 data-starting-style:opacity-0">
            <Spotlight {...spotlight} />
          </DialogPrimitive.Popup>
        ) : (
          <DialogPrimitive.Popup className="fixed inset-x-0 bottom-0 z-50 flex max-h-[88svh] flex-col gap-4 overflow-y-auto rounded-t-[28px] bg-card p-5 pt-6 text-card-foreground shadow-xl outline-none transition-[transform,opacity] duration-[var(--motion-slow)] ease-[var(--motion-ease-out)] data-ending-style:translate-y-full data-starting-style:translate-y-full sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:border sm:border-border sm:data-ending-style:translate-y-[-48%] sm:data-ending-style:opacity-0 sm:data-starting-style:translate-y-[-48%] sm:data-starting-style:opacity-0">
            <div className="space-y-1">
              <div className={MICRO_LABEL.replace("px-1 pb-1.5 ", "")}>What&apos;s new</div>
              <DialogPrimitive.Title className="font-heading text-2xl font-bold tracking-[-0.02em]">
                {whatsNewHeadline(view)}
              </DialogPrimitive.Title>
            </div>
            <WhatsNewGroups view={view} onOpen={leave} onMore={() => leave(HISTORY_HREF)} />
            <Button className="h-[50px] w-full shrink-0 rounded-2xl text-[15px]" onClick={dismiss}>
              Got it
            </Button>
            <p className="text-center text-xs text-muted-foreground">Every update is in Settings › About &amp; updates</p>
          </DialogPrimitive.Popup>
        )}
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** Settings > What's new: every entry this person has the feature for, by release. */
export function WhatsNewHistory() {
  const router = useRouter();
  const { userSettings } = useDataCache();
  const view = useWhatsNewHistory({ platform: "web", hidden: userSettings?.hidden_sections });
  return (
    <SettingsPanel icon={Sparkles} title="What's new">
      {view.total === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing yet.</p>
      ) : (
        <WhatsNewGroups view={view} collapsible onOpen={(href) => router.push(href)} />
      )}
    </SettingsPanel>
  );
}
