// HOUP-83: native port of the row portion of apps/web/src/app/documents/page.tsx's
// `DocumentCard`. Hearth §6 Document row grammar: the doc type as a glyph on
// a neutral tile leading, `type · one fact` meta (when it expires, warn
// < 30d, else how long ago it was added), and a PortalChipRow second line
// (tags -> filter in place, reminder, cost links), then who filed it. M3:
// tap or the trailing open icon opens preview, and the trailing "more" button
// asks the screen for the file's menu (core documentRowMenu, one sheet per
// screen). A hold gives the same menu: on the Documents page the list's own
// gesture tells a hold from a carry (ui FolderDragArea, HOUP-1129), elsewhere
// the row holds by itself (`useDocumentRowHold`). A tap on the type tile
// starts the screen's select mode, where a tap ticks the row instead.
import * as React from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import {
  CalendarClock,
  Check,
  Eye,
  FileText,
  MoreHorizontal,
} from '@homeup/ui/src/icons';
import { DOC_TYPE_GLYPH } from './doc-type-glyph';
import {
  Text,
  ListItem,
  ListItemContent,
  ListItemLeading,
  ListItemMeta,
  ListItemTitle,
  ListItemTrailing,
  LeadingTile,
  TickedTile,
  TickedWash,
  PortalChipRow,
  cn,
  haptics,
  stickerStyle,
  useHoldFill,
  useThemeMaterial,
  type ListItemProps,
  type PortalChipDef,
  memoRow,
  NameSwap,
  TileJump,
} from '@homeup/ui';
import {
  documentExpiryLabel,
  useFileSuggestions,
  documentExpiryBand,
  documentTypeHue,
  DOCUMENT_EXPIRY_BAND_COLOR,
  documentFooter,
  documentName,
  docTypeLabel,
  expiryDaysOf,
  metadataSummary,
  serviceLabel,
  timeAgo,
  useToday,
  documentMetadataValue,
  type DocumentLink,
  type UnifiedDocument,
  popPick,
} from '@homeup/core';

export function memberLabel(
  userId: string | null,
  profiles: Record<string, { email: string; name: string | null; avatar: string | null }>
): string {
  if (!userId) return 'Unassigned';
  const profile = profiles[userId];
  if (!profile) return 'Former member';
  return profile.name || profile.email || 'Member';
}

// Only expired and soon take a status hue, as a word (H2).
const EXPIRY_TONE_CLASS = { expired: 'text-destructive', soon: 'text-warning', later: 'text-muted-foreground' };

// HOUP-230/HOUP-198: matches task-row.tsx/setup-item-card.tsx's hold-to-edit timing.
const LONG_PRESS_MS = 500;
// Only a quick tap opens the file. A press held past this, then let go
// before the menu arms, was a hold that changed its mind: it does nothing.
const TAP_MAX_MS = 300;

const MENU_ACTION = [{ name: 'longpress', label: 'File actions' }];

interface DocumentRowProps {
  doc: UnifiedDocument;
  costLinks: DocumentLink[];
  costNames: Record<string, string>;
  memberProfiles: Record<string, { email: string; name: string | null; avatar: string | null }>;
  reminderTaskId: string | null;
  onPreview: (doc: UnifiedDocument) => void;
  /** A tap on the row shows the file sheet; the eye button and the menu still open the file. */
  onDetails?: (doc: UnifiedDocument) => void;
  /** The file's menu. */
  onMenu: (doc: UnifiedDocument) => void;
  /** A hold on the row, where no list around it reads the hold. */
  hold?: DocumentRowHold;
  onToggleTag: (tag: string) => void;
  /** Null when the reminder's task can't be opened (Tasks off). */
  onOpenReminder: ((taskId: string) => void) | null;
  onOpenLink: (link: Pick<DocumentLink, 'entity_type' | 'entity_id'>) => void;
  /** A tap left of this (in the window) is on the type tile: it starts select mode with this document ticked. */
  tickLeftOf?: number;
  onSelect?: (doc: UnifiedDocument) => void;
  /** Select mode: a tap ticks the row instead of opening it. */
  selecting?: boolean;
  selected?: boolean;
  /** The file is opening (its link is being fetched): the type tile shows a spinner. */
  opening?: boolean;
  onToggleSelect?: (doc: UnifiedDocument) => void;
  /** Tidy gives it a new name right now: the old one leaves and the new one comes in. */
  renaming?: boolean;
  /** Something was just done to it by a drop at the top: its tile jumps. */
  jumping?: boolean;
}

export type DocumentRowHold = Pick<ListItemProps, 'onLongPress' | 'onPressIn' | 'onPressOut' | 'holdProgress'>;

/** A hold that opens the file's menu, for a row outside the Documents list. */
export function useDocumentRowHold(onHold: () => void): DocumentRowHold {
  const fill = useHoldFill(LONG_PRESS_MS);
  return {
    onLongPress: () => {
      haptics.commit();
      onHold();
    },
    onPressIn: fill.start,
    onPressOut: fill.stop,
    holdProgress: fill.progress,
  };
}

function DocumentRowView({
  doc,
  costLinks,
  costNames,
  memberProfiles,
  reminderTaskId,
  onPreview,
  onDetails,
  onMenu,
  hold,
  onToggleTag,
  onOpenReminder,
  onOpenLink,
  tickLeftOf = 0,
  onSelect,
  selecting = false,
  selected = false,
  opening = false,
  onToggleSelect,
  renaming = false,
  jumping = false,
}: DocumentRowProps) {
  // The shared day clock (core useToday): this memoised row's "expires in" and "3d ago" move on at midnight.
  useToday();
  // HOUP-1056: suggestions nobody answered yet open the Filed card again for this file.
  const suggested = useFileSuggestions(doc);
  const expiryDays = expiryDaysOf(doc);
  const expiry = expiryDays != null && doc.expiryDate ? documentExpiryLabel(expiryDays, doc.expiryDate) : null;
  const added = timeAgo(doc.createdAt);
  const TypeGlyph = DOC_TYPE_GLYPH[doc.docType] ?? FileText;
  // Pop: a band down the left edge says expired (red) or expiring soon (gold).
  const material = useThemeMaterial();
  const band = material.pop ? documentExpiryBand(expiryDays) : null;
  const { look } = material;
  // Footer: who filed it and where it came from (core documentFooter, same on both apps).
  const footer = documentFooter(doc, (id) => memberLabel(id, memberProfiles), costNames);
  const pressedAtRef = React.useRef(0);

  // PC5: reminder + cost-link chips navigate away from Documents (to Tasks /
  // Costs / Groceries / Setup / Calendar), so they carry the "portal leaves
  // the section" accent tone; tags stay neutral (filter-in-place, PC5).
  const portalChips: PortalChipDef[] = doc.storeId
    ? [
        ...doc.tags.map((t) => ({ key: `tag-${t}`, label: `#${t}`, tone: 'neutral' as const, onOpen: () => onToggleTag(t) })),
        ...(reminderTaskId && onOpenReminder
          ? [{
              key: 'reminder',
              icon: <CalendarClock size={12} className="text-primary" />,
              label: 'Reminder',
              tone: 'accent' as const,
              onOpen: () => onOpenReminder(reminderTaskId),
            }]
          : []),
        ...costLinks.map((link) => ({
          key: `link-${link.id}`,
          label: serviceLabel(link.entity_type, link.entity_id, costNames),
          tone: 'accent' as const,
          onOpen: () => onOpenLink(link),
        })),
      ]
    : [];

  const meta = metadataSummary(doc.docType, doc.metadata);
  const name = documentName(doc);
  const tile = <LeadingTile hue={documentTypeHue(doc.docType)} Icon={TypeGlyph} size="md" />;
  const title = (
    <ListItemTitle>
      {name}
      {suggested && !hold && (
        <Text accessibilityLabel="Has a suggestion" className="text-muted-foreground">
          {' \u2022'}
        </Text>
      )}
    </ListItemTitle>
  );

  return (
    <ListItem
      // Docs sharing a cost sit next to each other; the order is the pairing,
      // so no coloured rail marks it (retired, Hearth §3).
      className={cn('items-start', band && 'pl-6')}
      // A hold is the list's (it lifts the file, or opens its menu), so only a
      // quick tap acts here. In select mode it ticks the row.
      {...hold}
      onPress={(e) => {
        const pressedAt = pressedAtRef.current;
        if (selecting) onToggleSelect?.(doc);
        else if (pressedAt && Date.now() - pressedAt > TAP_MAX_MS) return;
        else if (onSelect && e.nativeEvent.pageX < tickLeftOf) onSelect(doc);
        else (onDetails ?? onPreview)(doc);
      }}
      onPressIn={(e) => {
        pressedAtRef.current = Date.now();
        hold?.onPressIn?.(e);
      }}
      onPressOut={(e) => {
        // After `onPress` has read it. A screen reader's tap has no press before it, so none may be left over.
        queueMicrotask(() => (pressedAtRef.current = 0));
        hold?.onPressOut?.(e);
      }}
      // The menu, for a screen reader too.
      accessibilityActions={MENU_ACTION}
      onAccessibilityAction={() => onMenu(doc)}
      accessibilityState={selecting ? { selected } : opening ? { busy: true } : undefined}
    >
      {selecting && selected && <TickedWash />}
      {band && (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: 7,
            top: 10,
            bottom: 12,
            width: 10,
            ...stickerStyle({ fill: popPick(look, DOCUMENT_EXPIRY_BAND_COLOR[band]), line: 2, drop: 's', shape: 6 }, look),
          }}
        />
      )}
      <ListItemLeading>
        {/* A ticked file's tile turns into its tick. The tile wears the type's colour. */}
        {selecting && selected ? (
          <TickedTile key={doc.key} hue={documentTypeHue(doc.docType)} Icon={Check} />
        ) : !opening ? (
          renaming || jumping ? <TileJump key={doc.key} name={name} now={jumping}>{tile}</TileJump> : tile
        ) : (
          <View className="h-9 w-9 items-center justify-center rounded-xl bg-muted">
            <ActivityIndicator size="small" accessibilityLabel="Opening" />
          </View>
        )}
      </ListItemLeading>
      <ListItemContent className="gap-0.5">
        {renaming ? <NameSwap key={doc.key} name={name}>{title}</NameSwap> : title}
        {/* Meta grammar (§6 Document row, H6): type, one dot, one fact. */}
        <ListItemMeta>
          <Text className="text-caption text-muted-foreground">{docTypeLabel(doc.docType)}</Text>
          {expiry ? (
            <Text className={cn('text-caption', EXPIRY_TONE_CLASS[expiry.tone])}>{expiry.text}</Text>
          ) : (
            <Text className="text-caption text-muted-foreground">
              {added ? added.replace(/^Just now$/, 'just now') : 'just now'}
            </Text>
          )}
        </ListItemMeta>

        {meta.length > 0 && (
          <Text className="text-xs text-muted-foreground" numberOfLines={1}>
            {meta.map((f) => `${f.label} ${documentMetadataValue(f.value)}`).join(', ')}
          </Text>
        )}

        {/* Legacy files have no portals; what they belong to reads in the
            footer instead. */}
        {!selecting && doc.storeId && portalChips.length > 0 && (
          <PortalChipRow rowId={doc.key} chips={portalChips} className="mt-1" overflowTitle="Document" />
        )}

        {footer ? (
          <Text className="mt-0.5 text-xs text-muted-foreground/80" numberOfLines={1}>
            {footer}
          </Text>
        ) : null}
      </ListItemContent>

      {!selecting && (
        <ListItemTrailing>
          {/* The visible open path: a tap on the row opens too, but the
              icon says so. Same Eye as the menu's Open item. */}
          <Pressable
            onPress={() => onPreview(doc)}
            disabled={opening}
            hitSlop={6}
            accessibilityLabel="Open"
            accessibilityRole="button"
            className="-mt-1 h-9 w-9 items-center justify-center rounded-full"
          >
            <Eye size={16} className="text-muted-foreground" />
          </Pressable>
          <Pressable
            onPress={() => onMenu(doc)}
            hitSlop={6}
            accessibilityLabel="More actions"
            accessibilityRole="button"
            className="-mr-1.5 -mt-1 h-9 w-9 items-center justify-center rounded-full"
          >
            <MoreHorizontal size={16} className="text-muted-foreground" />
          </Pressable>
        </ListItemTrailing>
      )}
    </ListItem>
  );
}

/** Draws again only when its own document changes (ui memoRow), not on every render of the list around it. */
export const DocumentRow = memoRow(DocumentRowView);
