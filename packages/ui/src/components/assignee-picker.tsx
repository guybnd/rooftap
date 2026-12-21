// HOUP-120: native port of apps/web/src/app/setup/assignee-picker.tsx. Web
// anchor-positions a `createPortal`'d dropdown near the trigger (getBoundingClientRect
// + scroll/resize listeners + a document click-outside listener) because the
// DOM gives no portal-positioning primitive of its own; native has neither
// problem (no portal, no anchor math) so the picker opens as a `BottomSheet`
// list instead — same shape `SearchablePicker` already uses for this codebase.
import * as React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Check, Lock, Search, UserPlus } from '../icons';
import { GRAPHITE_HEAD, POP_INK, VAPOR, popPersonColour, type GroupMember } from '@homeup/core';
import { useThemeMaterial } from '../theme/theme-provider';
import { cn } from '../lib/cn';
import { CachedImage } from './cached-image';
import { select } from '../lib/haptics';
import { BottomSheet, withSheetPresence } from './bottom-sheet';
import { Input } from './input';
import { useSearchPill } from '../theme/sketch';

type MemberProfiles = Record<string, { email: string; name: string | null; avatar: string | null }>;

export function memberLabel(userId: string | null, profiles: MemberProfiles): string {
  if (!userId) return 'Unassigned';
  const profile = profiles[userId];
  if (!profile) return 'Former member';
  return profile.name || profile.email || 'Member';
}

function isFormerMember(userId: string | null, profiles: MemberProfiles): boolean {
  return !!userId && !profiles[userId];
}

function matchesQuery(member: GroupMember, profiles: MemberProfiles, q: string): boolean {
  const profile = profiles[member.user_id];
  const haystack = `${profile?.name ?? ''} ${profile?.email ?? ''}`.toLowerCase();
  return haystack.includes(q);
}

function memberAvatar(userId: string | null, profiles: MemberProfiles): string | null {
  if (!userId) return null;
  return profiles[userId]?.avatar ?? null;
}

/**
 * Pop (audit pick rowmarks A): one avatar style everywhere. A circle in the
 * person's colour with an ink outline and their initial; a photo keeps the
 * ink outline. Unassigned is a dashed ink circle (PopUnassigned).
 */
function usePopAvatarInk(): string | null {
  const { pop, scheme } = useThemeMaterial();
  return pop ? (scheme === 'dark' ? VAPOR.ink : POP_INK) : null;
}

export function PopUnassigned({ size = 24 }: { size?: number }) {
  const ink = usePopAvatarInk();
  return (
    <View
      style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 2, borderStyle: 'dashed', borderColor: ink ?? undefined }}
      className={cn('items-center justify-center', !ink && 'border-warning/60')}
    >
      <UserPlus size={size * 0.48} color={ink ?? undefined} className={ink ? undefined : 'text-warning'} />
    </View>
  );
}

export function Avatar({ userId, profiles, size = 24, ringed = false }: { userId: string | null; profiles: MemberProfiles; size?: number; ringed?: boolean }) {
  const avatarUrl = memberAvatar(userId, profiles);
  const label = memberLabel(userId, profiles);
  const ink = usePopAvatarInk();
  const soft = useThemeMaterial().kit.sticker === 'soft';

  if (ink) {
    const ring = { width: size, height: size, borderRadius: size / 2, borderWidth: 2, borderColor: ink } as const;
    if (avatarUrl) return <CachedImage uri={avatarUrl} style={ring} />;
    return (
      <View style={[ring, { backgroundColor: userId ? popPersonColour(userId) : '#FFFFFF', alignItems: 'center', justifyContent: 'center' }]}>
        <Text style={{ fontSize: size * 0.44, lineHeight: size * 0.5, includeFontPadding: false, fontFamily: 'ArchivoBlack_400Regular', color: ink }}>
          {label.charAt(0).toUpperCase()}
        </Text>
      </View>
    );
  }

  // A soft-sticker kit (Graphite): a circle in the person's colour, dark initial (mock .ini).
  if (soft && userId && !avatarUrl) {
    const a = GRAPHITE_HEAD.avatar;
    return (
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: popPersonColour(userId), alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: Math.round(size * a.text), lineHeight: Math.round(size * a.text) + 1, includeFontPadding: false, fontWeight: a.weight, color: a.ink }}>
          {label.charAt(0).toUpperCase()}
        </Text>
      </View>
    );
  }

  if (avatarUrl) {
    return (
      <CachedImage
        uri={avatarUrl}
        style={{ width: size, height: size, borderRadius: size / 2 }}
        className={cn(ringed && 'border-2 border-axis')}
      />
    );
  }

  return (
    <View
      style={{ width: size, height: size, borderRadius: size / 2 }}
      className={cn('items-center justify-center bg-muted', ringed && 'border-2 border-axis')}
    >
      <Text
        style={{ fontSize: size * 0.42, lineHeight: size * 0.42, includeFontPadding: false, textAlignVertical: 'center' }}
        className="font-medium uppercase text-muted-foreground"
      >
        {label.charAt(0)}
      </Text>
    </View>
  );
}

/** Several people's faces, overlapped, up to `max`, then "+N". One id renders a plain Avatar. */
export function AvatarStack({ ids, profiles, size = 22, max = 3 }: { ids: readonly string[]; profiles: MemberProfiles; size?: number; max?: number }) {
  if (ids.length === 0) return null;
  if (ids.length === 1) return <Avatar userId={ids[0]} profiles={profiles} size={size} />;
  const shown = ids.slice(0, max);
  const more = ids.length - shown.length;
  return (
    <View className="flex-row items-center" accessibilityLabel={ids.map((id) => memberLabel(id, profiles)).join(', ')}>
      {shown.map((id, i) => (
        <View key={id} style={{ marginLeft: i === 0 ? 0 : -size * 0.3, borderRadius: size, padding: 1 }} className="bg-background">
          <Avatar userId={id} profiles={profiles} size={size} />
        </View>
      ))}
      {more > 0 && (
        <View style={{ marginLeft: -size * 0.3, width: size + 2, height: size + 2, borderRadius: size }} className="items-center justify-center border border-background bg-muted">
          <Text style={{ fontSize: size * 0.4 }} className="font-medium text-muted-foreground">+{more}</Text>
        </View>
      )}
    </View>
  );
}

export interface AssigneePickerProps {
  value: string | null;
  groupMembers: GroupMember[];
  memberProfiles: MemberProfiles;
  disabled?: boolean;
  /** When === value, the trigger avatar gets an accent ring ("mine"). */
  currentUserId?: string | null;
  /** Called with '' for Unassigned (not null) — matches the rest of the codebase's assignment plumbing. */
  onChange: (userId: string) => void;
  showLabel?: boolean;
  className?: string;
  /** Everyone the item is for, first = value; more than one shows their faces stacked. A pick sets one person. */
  people?: readonly string[];
  /** The item is "Just me": a lock shows where the face would. */
  isPrivate?: boolean;
  /** Offers "Just me" first in the list; a tap switches the item between private and shared. */
  onTogglePrivate?: () => void;
}

export function AssigneePicker({
  value,
  groupMembers,
  memberProfiles,
  disabled = false,
  currentUserId,
  onChange,
  showLabel = false,
  className,
  people,
  isPrivate = false,
  onTogglePrivate,
}: AssigneePickerProps) {
  const [open, setOpen] = React.useState(false);
  const mine = !!currentUserId && value === currentUserId;
  const popMarks = !!usePopAvatarInk();

  return (
    <View className={className}>
      <Pressable
        disabled={disabled}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={isPrivate ? 'Just me' : value ? `Assigned to ${memberLabel(value, memberProfiles)}` : 'Unassigned'}
        className="flex-row items-center gap-1.5 disabled:opacity-50"
      >
        {/* Pop: a private item shows its owner's face; the lock sits by the title (rowmarks A). */}
        {isPrivate && popMarks && (value || currentUserId) ? (
          <Avatar userId={value || currentUserId || null} profiles={memberProfiles} size={24} />
        ) : isPrivate ? (
          <View className="h-[22px] w-[22px] items-center justify-center rounded-full border border-primary bg-muted">
            <Lock size={11} className="text-foreground" />
          </View>
        ) : people && people.length > 1 ? (
          <AvatarStack ids={people} profiles={memberProfiles} size={22} max={2} />
        ) : value ? (
          <Avatar userId={value} profiles={memberProfiles} size={popMarks ? 24 : 22} ringed={mine} />
        ) : popMarks ? (
          <PopUnassigned size={24} />
        ) : (
          <View className="h-[22px] w-[22px] items-center justify-center rounded-full border border-dashed border-warning/60">
            <UserPlus size={11} className="text-warning" />
          </View>
        )}
        {showLabel && (
          <Text numberOfLines={1} className="max-w-[7rem] text-caption text-muted-foreground">
            {isPrivate ? 'Just me' : memberLabel(value, memberProfiles)}
          </Text>
        )}
      </Pressable>

      <AssigneeSheet
        open={open}
        onOpenChange={setOpen}
        value={value}
        groupMembers={groupMembers}
        memberProfiles={memberProfiles}
        onChange={onChange}
        isPrivate={isPrivate}
        onTogglePrivate={onTogglePrivate}
      />
    </View>
  );
}

interface AssigneeSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: string | null;
  groupMembers: GroupMember[];
  memberProfiles: MemberProfiles;
  onChange: (userId: string) => void;
  isPrivate: boolean;
  onTogglePrivate?: () => void;
}

/**
 * The picker's list. Every task, setup and grocery row has a picker, so the
 * list mounts only while open (SheetPresence): a closed one used to run its
 * hooks and build its member rows on every row's render (HOUP-968).
 */
function AssigneeSheetView({ open, onOpenChange, value, groupMembers, memberProfiles, onChange, isPrivate, onTogglePrivate }: AssigneeSheetProps) {
  const [query, setQuery] = React.useState('');
  const searchPill = useSearchPill();
  const former = isFormerMember(value, memberProfiles);
  const q = query.trim().toLowerCase();
  const filteredMembers = q ? groupMembers.filter((m) => matchesQuery(m, memberProfiles, q)) : groupMembers;

  const choose = (userId: string) => {
    select();
    onChange(userId);
    onOpenChange(false);
    setQuery('');
  };

  return (
      <BottomSheet
        open={open}
        onOpenChange={(o) => {
          onOpenChange(o);
          if (!o) setQuery('');
        }}
        className="max-h-[70%]"
      >
        <View className="border-b border-border px-4 pb-3">
          <View className="flex-row items-center gap-2" style={searchPill}>
          <Search size={16} className="shrink-0 text-muted-foreground" />
          <Input
            value={query}
            onChangeText={setQuery}
            placeholder="Search…"
            autoFocus
            className="h-8 flex-1 border-0 px-0"
          />
          </View>
        </View>

        <ScrollView className="max-h-96 px-2 py-1" contentContainerClassName="gap-0.5">
          {onTogglePrivate && !q && (
            <Pressable
              accessibilityRole="menuitem"
              accessibilityState={{ selected: isPrivate }}
              onPress={() => {
                select();
                onTogglePrivate();
                onOpenChange(false);
              }}
              className="flex-row items-center justify-between gap-2 rounded-lg px-3 py-2.5"
            >
              <View className="flex-row items-center gap-2.5">
                <View className="h-[22px] w-[22px] items-center justify-center rounded-full bg-muted">
                  <Lock size={11} className="text-foreground" />
                </View>
                <Text className="text-body text-foreground">Just me</Text>
              </View>
              {isPrivate && <Check size={16} className="text-primary" />}
            </Pressable>
          )}
          <Pressable
            accessibilityRole="menuitem"
            onPress={() => choose('')}
            className="flex-row items-center justify-between gap-2 rounded-lg px-3 py-2.5"
          >
            <View className="flex-row items-center gap-2.5">
              <View className="h-[22px] w-[22px] items-center justify-center rounded-full border border-dashed border-warning/60">
                <UserPlus size={11} className="text-warning" />
              </View>
              <Text className="text-body text-foreground">Unassigned</Text>
            </View>
            {!value && <Check size={16} className="text-primary" />}
          </Pressable>

          {former && value && (
            <View className="flex-row items-center justify-between gap-2 rounded-lg px-3 py-2.5">
              <View className="flex-row items-center gap-2.5">
                <Avatar userId={value} profiles={memberProfiles} size={22} />
                <Text className="text-body italic text-muted-foreground">{memberLabel(value, memberProfiles)}</Text>
              </View>
              <Check size={16} className="text-primary" />
            </View>
          )}

          {q && filteredMembers.length === 0 ? (
            <Text className="px-3 py-6 text-center text-sm text-muted-foreground">No matches</Text>
          ) : (
            filteredMembers.map((m) => {
              const selected = !isPrivate && value === m.user_id;
              return (
                <Pressable
                  key={m.user_id}
                  accessibilityRole="menuitem"
                  accessibilityState={{ selected }}
                  onPress={() => choose(m.user_id)}
                  className="flex-row items-center justify-between gap-2 rounded-lg px-3 py-2.5"
                >
                  <View className="flex-row items-center gap-2.5">
                    <Avatar userId={m.user_id} profiles={memberProfiles} size={22} />
                    <Text numberOfLines={1} className="text-body text-foreground">
                      {memberLabel(m.user_id, memberProfiles)}
                    </Text>
                  </View>
                  {selected && <Check size={16} className="text-primary" />}
                </Pressable>
              );
            })
          )}
        </ScrollView>
      </BottomSheet>
  );
}

const AssigneeSheet = withSheetPresence(AssigneeSheetView);
