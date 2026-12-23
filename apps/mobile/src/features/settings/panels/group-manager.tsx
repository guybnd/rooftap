// HOUP-84: native port of apps/web/src/components/group-manager.tsx. Zero-prop
// settings panel (see settings-content.tsx contract) driven by useDataCache()
// (group, groupMembers, memberProfiles, isGroupOwner, currentUserId,
// sentInvitations, pendingInvitations, isOnline, refresh — all added to the
// native DataCacheProvider for this ticket). Mutations go through
// @homeup/core's data/group-admin.ts helpers (shared with web), followed by
// refresh().
//
// HOUP-139: rename/remove/cancel-invite now surface via the universal toast
// host instead of a blocking alert on failure — mirrors web group-manager.tsx's
// sonner copy ("Group renamed" / "Member removed" / "Invitation cancelled").
// The people, handing the home over and leaving it: core useHouseholdPeople. Member rows/pending-invite rows/sent-
// invite rows are rebuilt on @homeup/ui's ListGroup/ListItem three-slot
// anatomy (Hearth) rather than web's raw `divide-y` rows.
import * as React from 'react';
import { View } from 'react-native';
import { Check, ChevronRight, Mail, Pencil, Plus, QrCode, Trash2, Users, X } from '@homeup/ui/src/icons';
import { useRouter } from 'expo-router';
import {
  Text,
  Button,
  Input,
  ListItem,
  ListItemContent,
  ListItemLeading,
  ListItemMeta,
  ListItemTitle,
  ListItemTrailing,
  SearchablePicker,
  cn,
} from '@homeup/ui';
import { timeAgo, type GroupInvitation, useGroupManager, householdCurrency, useModules } from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { getCurrentSupabaseClient } from '@/lib/supabase-client';
import { AcceptInvitationDialog } from './accept-invitation-dialog';
import { SettingsInset, SettingsLabel, SettingsPanel } from './settings-panel';

export function GroupManager() {
  const router = useRouter();
  const modules = useModules();
  const { group, groupMembers, memberProfiles, isGroupOwner, currentUserId, sentInvitations, pendingInvitations, isOnline, refresh } = useDataCache();
  const m = useGroupManager({ group, groupMembers, memberProfiles, isGroupOwner, currentUserId, sentInvitations, isOnline, getClient: getCurrentSupabaseClient, refresh });
  const pending = pendingInvitations.length > 0 && <PendingInvitationsCard invitations={pendingInvitations} onAccept={m.accept} onDecline={m.decline} />;
  const accepting = m.accepting && <AcceptInvitationDialog invitation={m.accepting} onAccept={m.closeAccept} onDecline={m.closeAccept} />;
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
        icon={Users}
        title={
          m.editingName ? (
            <View className="min-w-0 flex-1 flex-row items-center gap-1">
              <Input
                value={m.name}
                onChangeText={m.setName}
                className="h-9 min-w-0 flex-1"
                accessibilityLabel="Household name"
                autoFocus
                onSubmitEditing={m.rename}
                returnKeyType="done"
              />
              <Button size="icon-sm" variant="ghost" onPress={m.rename} accessibilityLabel="Save name">
                <Check size={16} className="text-foreground" />
              </Button>
              <Button size="icon-sm" variant="ghost" onPress={m.cancelName} accessibilityLabel="Cancel rename">
                <X size={16} className="text-foreground" />
              </Button>
            </View>
          ) : (
            <>
              <Text numberOfLines={1} className="shrink font-heading text-title font-semibold text-foreground">
                {group.name}
              </Text>
              {isGroupOwner && (
                <Button
                  size="icon-sm"
                  variant="ghost"
                  onPress={m.editName}
                  accessibilityLabel="Rename household"
                >
                  <Pencil size={14} className="text-muted-foreground" />
                </Button>
              )}
            </>
          )
        }
        action={
          m.editingName ? undefined : (
            <Text className="shrink-0 text-xs tabular-nums text-muted-foreground">
              {m.memberCount}
            </Text>
          )
        }
      >
        <SettingsInset>
          {m.people.map((person) => (
            <ListItem key={person.id} className="min-h-[56px] items-center px-3.5">
              {/* People's identity is the avatar; an accent ring marks you
                  (Hearth §3), never a tinted fill. */}
              <ListItemLeading className="mt-0">
                <View className={cn('rounded-full p-0.5', person.isYou ? 'border-2 border-primary' : 'border-2 border-transparent')}>
                  <View className="size-8 items-center justify-center rounded-full bg-muted">
                    <Text className="text-xs font-semibold text-muted-foreground">{person.initial}</Text>
                  </View>
                </View>
              </ListItemLeading>
              <ListItemContent>
                <ListItemTitle>
                  <Text numberOfLines={1} className="text-sm font-medium text-foreground">
                    {person.name}
                  </Text>
                </ListItemTitle>
                <ListItemMeta>
                  <Text numberOfLines={1} className="text-caption text-muted-foreground">
                    {person.meta}
                  </Text>
                </ListItemMeta>
              </ListItemContent>
              {(person.makeOwner || person.remove) && (
                <ListItemTrailing className="mt-0">
                  {person.makeOwner && (
                    <Button size="sm" variant="ghost" onPress={person.makeOwner} accessibilityLabel={`Make ${person.name} the owner`}>
                      <Text className="text-sm font-medium text-primary">Make owner</Text>
                    </Button>
                  )}
                  {person.remove && (
                    <Button size="icon-sm" variant="ghost" className="-mr-2" onPress={person.remove} accessibilityLabel={`Remove ${person.name}`}>
                      <Trash2 size={15} className="text-muted-foreground" />
                    </Button>
                  )}
                </ListItemTrailing>
              )}
            </ListItem>
          ))}
          {m.leaveRow && (
            <ListItem className="min-h-[56px] items-center px-3.5" onPress={m.leaveRow.leave ?? undefined} disabled={!m.leaveRow.leave}>
              <ListItemContent>
                <ListItemTitle>
                  <Text className="text-sm font-medium text-foreground">{m.leaveRow.label}</Text>
                </ListItemTitle>
                <ListItemMeta>
                  <Text className="text-caption text-muted-foreground">{m.leaveRow.meta}</Text>
                </ListItemMeta>
              </ListItemContent>
              {m.leaveRow.leave && (
                <ListItemTrailing className="mt-0">
                  <ChevronRight size={16} className="text-muted-foreground" />
                </ListItemTrailing>
              )}
            </ListItem>
          )}
        </SettingsInset>

        {/* Region: drives currency formatting everywhere, plus curated local
            content (retailers, listing sources, moving checklist, grocery
            staples) for the countries that have it. */}
        <View className="gap-1.5">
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
              <Text className="px-1 text-caption text-muted-foreground">
                {m.region.curated
                  ? 'Local shopping and moving suggestions included'
                  : 'No local shopping or moving suggestions here yet'}
              </Text>
            </>
          ) : (
            <View className="flex-row items-center gap-2 self-start rounded-lg bg-muted/40 px-3 py-1.5">
              <Text className="text-sm font-medium text-foreground">
                {m.region.label}
              </Text>
            </View>
          )}
        </View>

        {/* Currency: what money is shown in. Defaults to the region's, and
            only relabels amounts, never converts them. */}
        <View className="gap-1.5">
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
              <Text className="px-1 text-caption text-muted-foreground">
                Switching relabels amounts already entered. It doesn't convert them
              </Text>
            </>
          ) : (
            <View className="flex-row items-center gap-2 self-start rounded-lg bg-muted/40 px-3 py-1.5">
              <Text className="text-sm font-medium tabular-nums text-foreground">{householdCurrency(group)}</Text>
            </View>
          )}
        </View>

        {isGroupOwner && sentInvitations.length > 0 && (
          <View className="gap-1.5">
            <SettingsLabel>Invited</SettingsLabel>
            <SettingsInset>
              {m.invited.map((inv) => (
                <ListItem key={inv.id} className="min-h-12 items-center px-3.5 py-1.5">
                  <ListItemContent>
                    <Text numberOfLines={1} className="text-sm text-muted-foreground">
                      {inv.name}
                    </Text>
                  </ListItemContent>
                  <ListItemTrailing className="mt-0">
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      className="-mr-2"
                      onPress={() => m.cancelInvite(inv.id)}
                      accessibilityLabel="Cancel invitation"
                    >
                      <X size={15} className="text-muted-foreground" />
                    </Button>
                  </ListItemTrailing>
                </ListItem>
              ))}
            </SettingsInset>
          </View>
        )}

        {isGroupOwner && (
          <View className="gap-1.5">
            <SettingsLabel>Invite</SettingsLabel>
            {modules.server('household.invite-links') && (
              <Button variant="outline" size="lg" className="justify-start" onPress={() => router.push('/invite')}>
                <QrCode size={16} className="text-foreground" />
                <Text className="text-sm font-medium text-foreground">Share a link or QR code</Text>
              </Button>
            )}
            <View className="flex-row items-center gap-2">
              <Input
                placeholder="Or invite by email"
                value={m.invite.email}
                onChangeText={m.invite.setEmail}
                className="h-9 min-w-0 flex-1"
                onSubmitEditing={m.invite.send}
                returnKeyType="done"
                editable={isOnline}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                accessibilityLabel="Invite by email"
              />
              <Button size="sm" className="px-3" onPress={m.invite.send} disabled={m.invite.disabled}>
                <Plus size={14} className="text-primary-foreground" />
                <Text className="text-sm font-medium text-primary-foreground">Invite</Text>
              </Button>
            </View>
            {m.invite.error && <Text className="px-1 text-caption text-destructive">{m.invite.error}</Text>}
          </View>
        )}
      </SettingsPanel>

      {accepting}
    </>
  );
}

function PendingInvitationsCard({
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
    <SettingsPanel icon={Mail} title="Pending invitations">
      <SettingsInset>
        {invitations.map((inv) => (
          <ListItem key={inv.id} className="items-center px-3.5">
            <ListItemContent>
              <ListItemTitle>{inv.group_name ?? 'A group'}</ListItemTitle>
              <ListItemMeta>
                <Text className="text-caption text-muted-foreground">Invited {timeAgo(inv.created_at)}</Text>
              </ListItemMeta>
            </ListItemContent>
            <ListItemTrailing className="mt-0 gap-1.5">
              <Button size="sm" variant="outline" onPress={() => onDecline(inv.id)}>
                Decline
              </Button>
              <Button size="sm" onPress={() => onAccept(inv)}>
                Accept
              </Button>
            </ListItemTrailing>
          </ListItem>
        ))}
      </SettingsInset>
    </SettingsPanel>
  );
}
