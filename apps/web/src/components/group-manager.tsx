"use client";

import { createClient } from "@/lib/supabase/client";
import { useDataCache } from "@/lib/data-cache";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SettingsInset, SettingsLabel, SettingsPanel } from "@/components/settings-panel";
import { PlusIcon, TrashIcon, PencilIcon, CheckIcon, XIcon, UsersIcon, MailIcon, QrCodeIcon, ChevronRight } from "@/components/ui/icons";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { AcceptInvitationDialog } from "@/components/accept-invitation-dialog";
import { SearchablePicker } from "@/components/ui/searchable-picker";
import { timeAgo, householdCurrency, useGroupManager, type GroupInvitation } from '@homeup/core';

export function GroupManager() {
  const { group, groupMembers, memberProfiles, isGroupOwner, currentUserId, sentInvitations, pendingInvitations, isOnline, refresh } = useDataCache();
  const m = useGroupManager({ group, groupMembers, memberProfiles, isGroupOwner, currentUserId, sentInvitations, isOnline, getClient: createClient, refresh });
  const pending = pendingInvitations.length > 0 && <PendingInvitationsPanel invitations={pendingInvitations} onAccept={m.accept} onDecline={m.decline} />;
  const accepting = m.accepting && <AcceptInvitationDialog invitation={m.accepting} open onClose={m.closeAccept} />;
  if (!group) {
    return (
      <>
        {pending}
        {accepting}
      </>
    );
  }

  return (
    <>
      {pending}

      <SettingsPanel
        icon={UsersIcon}
        title={
          m.editingName ? (
            <span className="flex min-w-0 flex-1 items-center gap-1">
              <Input
                value={m.name}
                onChange={(e) => m.setName(e.target.value)}
                className="h-8 min-w-0 flex-1 font-sans text-sm font-normal"
                aria-label="Household name"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === "Enter") m.rename();
                  if (e.key === "Escape") m.cancelName();
                }}
              />
              <Button size="icon" variant="ghost" onClick={m.rename} aria-label="Save name">
                <CheckIcon className="h-4 w-4" />
              </Button>
              <Button size="icon" variant="ghost" onClick={m.cancelName} aria-label="Cancel rename">
                <XIcon className="h-4 w-4" />
              </Button>
            </span>
          ) : (
            <>
              <span className="truncate">{group.name}</span>
              {isGroupOwner && (
                <Button
                  size="icon-sm"
                  variant="ghost"
                  className="text-muted-foreground"
                  onClick={m.editName}
                  aria-label="Rename household"
                >
                  <PencilIcon className="h-3.5 w-3.5" />
                </Button>
              )}
            </>
          )
        }
        action={
          m.editingName ? undefined : (
            <span className="text-xs text-muted-foreground tabular-nums">
              {m.memberCount}
            </span>
          )
        }
      >
        <SettingsInset>
          {m.people.map((person) => (
            <div key={person.id} className="flex min-h-[56px] items-center gap-3 px-3.5 py-2.5">
              {/* People's identity is the avatar; the accent ring marks you
                  (Hearth §3), never a tinted fill. */}
              {person.avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={person.avatar}
                  alt=""
                  className={cn("h-8 w-8 rounded-full shrink-0 object-cover", person.isYou && "ring-2 ring-primary ring-offset-2 ring-offset-card")}
                />
              ) : (
                <div
                  className={cn(
                    "h-8 w-8 rounded-full bg-muted flex items-center justify-center shrink-0",
                    person.isYou && "ring-2 ring-primary ring-offset-2 ring-offset-card"
                  )}
                >
                  <span className="text-xs font-semibold text-muted-foreground">{person.initial}</span>
                </div>
              )}
              <div className="flex-1 min-w-0">
                <span className="block truncate text-sm font-medium">{person.name}</span>
                <span className="text-xs text-muted-foreground truncate block">{person.meta}</span>
              </div>
              {person.makeOwner && (
                <Button size="sm" variant="ghost" className="text-primary" onClick={person.makeOwner} aria-label={`Make ${person.name} the owner`}>
                  Make owner
                </Button>
              )}
              {person.remove && (
                <Button
                  size="icon"
                  variant="ghost"
                  className="-mr-2 text-muted-foreground hover:text-destructive"
                  onClick={person.remove}
                  aria-label={`Remove ${person.name}`}
                >
                  <TrashIcon className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          ))}
          {m.leaveRow && (
            <button
              type="button"
              onClick={() => void m.leaveRow?.leave?.()}
              disabled={!m.leaveRow.leave}
              className="flex min-h-[56px] w-full items-center gap-3 px-3.5 py-2.5 text-left enabled:hover:bg-muted/40"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{m.leaveRow.label}</span>
                <span className="block text-xs text-muted-foreground">{m.leaveRow.meta}</span>
              </span>
              {m.leaveRow.leave && <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />}
            </button>
          )}
        </SettingsInset>

        {/* Region: drives currency formatting everywhere, plus curated
            local content (retailers, listing sources, moving checklist,
            grocery staples) for the countries that have it. */}
        <div className="space-y-1.5">
          <SettingsLabel>Region</SettingsLabel>
          {isGroupOwner ? (
            <>
              <SearchablePicker
                options={m.region.options}
                value={m.region.value}
                onChange={m.region.change}
                disabled={m.region.disabled}
                placeholder="Select a region"
                searchPlaceholder="Search countries"
                emptyText="No matching country"
                ariaLabel="Household region"
              />
              <p className="px-1 text-xs text-muted-foreground">
                {m.region.curated
                  ? "Local shopping and moving suggestions included"
                  : "No local shopping or moving suggestions here yet"}
              </p>
            </>
          ) : (
            <div className="inline-flex items-center gap-2 rounded-lg bg-muted/40 px-3 py-1.5">
              <span className="text-sm font-medium">
                {m.region.label}
              </span>
            </div>
          )}
        </div>

        {/* Currency: what money is shown in. Defaults to the region's, and
            only relabels amounts, never converts them. */}
        <div className="space-y-1.5">
          <SettingsLabel>Currency</SettingsLabel>
          {isGroupOwner ? (
            <>
              <SearchablePicker
                options={m.currency.options}
                value={m.currency.value}
                onChange={m.currency.change}
                disabled={m.currency.disabled}
                placeholder="Select a currency"
                searchPlaceholder="Search currencies"
                emptyText="No matching currency"
                ariaLabel="Household currency"
              />
              <p className="px-1 text-xs text-muted-foreground">
                Switching relabels amounts already entered. It doesn&apos;t convert them
              </p>
            </>
          ) : (
            <div className="inline-flex items-center gap-2 rounded-lg bg-muted/40 px-3 py-1.5">
              <span className="text-sm font-medium tabular-nums">{householdCurrency(group)}</span>
            </div>
          )}
        </div>

        {isGroupOwner && sentInvitations.length > 0 && (
          <div className="space-y-1.5">
            <SettingsLabel>Invited</SettingsLabel>
            <SettingsInset>
              {m.invited.map((inv) => (
                <div key={inv.id} className="flex min-h-[48px] items-center justify-between gap-2 px-3.5 py-1.5">
                  <span className="text-sm text-muted-foreground truncate">
                    {inv.name}
                  </span>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="-mr-2 text-muted-foreground hover:text-destructive"
                    onClick={() => m.cancelInvite(inv.id)}
                    aria-label="Cancel invitation"
                  >
                    <XIcon className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
            </SettingsInset>
          </div>
        )}

        {isGroupOwner && (
          <div className="space-y-1.5">
            <SettingsLabel>Invite</SettingsLabel>
            <Link href="/invite" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "w-full justify-start")}>
              <QrCodeIcon className="h-4 w-4" />
              Share a link or QR code
            </Link>
            <div className="flex items-center gap-2">
              <Input
                type="email"
                placeholder="Or invite by email"
                value={m.invite.email}
                onChange={(e) => m.invite.setEmail(e.target.value)}
                className="h-9 flex-1"
                onKeyDown={(e) => e.key === "Enter" && m.invite.send()}
                disabled={!isOnline}
                aria-label="Invite by email"
              />
              <Button
                size="lg"
                onClick={m.invite.send}
                disabled={m.invite.disabled}
                className="px-3"
              >
                <PlusIcon className="h-4 w-4" />
                Invite
              </Button>
            </div>
            {m.invite.error && <p className="px-1 text-xs text-destructive">{m.invite.error}</p>}
          </div>
        )}
      </SettingsPanel>

      {accepting}
    </>
  );
}

function PendingInvitationsPanel({
  invitations,
  onAccept,
  onDecline,
}: {
  invitations: GroupInvitation[];
  onAccept: (inv: GroupInvitation) => void;
  onDecline: (invitationId: string) => void;
}) {
  // H2: a neutral panel, not a coral-tinted callout. Accept is this view's
  // one primary action.
  return (
    <SettingsPanel icon={MailIcon} title="Pending invitations">
      <SettingsInset>
        {invitations.map((inv) => (
          <div key={inv.id} className="flex items-center justify-between gap-2 px-3.5 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium truncate">{inv.group_name ?? "A group"}</p>
              <p className="text-xs text-muted-foreground">Invited {timeAgo(inv.created_at)}</p>
            </div>
            <div className="flex items-center gap-1.5">
              <Button size="lg" variant="outline" onClick={() => onDecline(inv.id)}>
                Decline
              </Button>
              <Button size="lg" onClick={() => onAccept(inv)}>
                Accept
              </Button>
            </div>
          </div>
        ))}
      </SettingsInset>
    </SettingsPanel>
  );
}
