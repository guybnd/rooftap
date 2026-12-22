// HOUP-83: native port of the row portion of apps/web/src/app/documents/page.tsx's
// `DocumentCard`. Hearth §6 Document row grammar: the doc type as a glyph on
// a neutral tile leading, `type · one fact` meta (when it expires, warn
// < 30d, else how long ago it was added), and a PortalChipRow second line
// (tags -> filter in place, reminder, cost links), then who filed it. M3:
// tap or the trailing open icon opens preview, long-press (+ a trailing
// "more" button as the visible path) opens a BottomSheet actions menu.
// Legacy (non-store) files get the same menu; their first action adopts
// them into the store. The menu's Select
// starts the screen's select mode, where a tap ticks the row instead.
import * as React from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import {
  BookOpen,
  CalendarClock,
  CalendarPlus,
  Car,
  Check,
  Eye,
  FileText,
  HeartPulse,
  IdCard,
  FolderInput,
  Image as ImageIcon,
  Key,
  Landmark,
  ListChecks,
  MoreHorizontal,
  Pencil,
  Receipt,
  Share2,
  Shield,
  ShieldCheck,
  Signature,
  Sparkles,
  Trash2,
  Wrench,
  type IconComponent,
} from '@homeup/ui/src/icons';
import {
  Text,
  BottomSheet,
  ListGroup,
  ListItem,
  ListItemContent,
  ListItemLeading,
  ListItemMeta,
  ListItemTitle,
  ListItemTrailing,
  LeadingTile,
  PortalChipRow,
  cn,
  haptics,
  stickerStyle,
  useHoldFill,
  useThemeMaterial,
  type PortalChipDef,
  memoRow,
} from '@homeup/ui';
import {
  documentExpiryLabel,
  useFileSuggestions,
  documentExpiryBand,
  documentTypeHue,
  DOCUMENT_EXPIRY_BAND_COLOR,
  documentFooter,
  docTypeLabel,
  expiryDaysOf,
  metadataSummary,
  serviceLabel,
  timeAgo,
  useToday,
  documentMetadataValue,
  type DocumentLink,
  type UnifiedDocument,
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

// Hearth §6 Document row: the leading chip is the doc type, a glyph on a
// neutral inset tile. Type is identity, not state, and v2 retired per-type
// tint rings, so it takes no hue (H2). Same glyphs as web's page.tsx.
export const DOC_TYPE_GLYPH: Record<string, IconComponent> = {
  invoice: FileText,
  receipt: Receipt,
  warranty: ShieldCheck,
  manual: BookOpen,
  contract: Signature,
  photo: ImageIcon,
  id_personal: IdCard,
  insurance: Shield,
  lease_contract: Key,
  tax_financial: Landmark,
  medical: HeartPulse,
  vehicle: Car,
  appliance_manual: Wrench,
  bill: Receipt,
  other: FileText,
};

// Only expired and soon take a status hue, as a word (H2).
const EXPIRY_TONE_CLASS = { expired: 'text-destructive', soon: 'text-warning', later: 'text-muted-foreground' };

// HOUP-230/HOUP-198: matches task-row.tsx/setup-item-card.tsx's hold-to-edit
// timing. This row has no SwipeActions to arbitrate against, so the fill is
// driven straight off ListItem's own onPressIn/onPressOut — no Pan-gesture
// conflict to route around (see HOUP-198's task-row.tsx header comment).
const LONG_PRESS_MS = 500;
// Only a quick tap opens the file. A press held past this, then let go
// before the menu arms, was a hold that changed its mind: it does nothing.
const TAP_MAX_MS = 300;

interface DocumentRowProps {
  doc: UnifiedDocument;
  costLinks: DocumentLink[];
  costNames: Record<string, string>;
  memberProfiles: Record<string, { email: string; name: string | null; avatar: string | null }>;
  reminderTaskId: string | null;
  onPreview: (doc: UnifiedDocument) => void;
  /** A tap on the row shows the file sheet; the eye button and the menu still open the file. */
  onDetails?: (doc: UnifiedDocument) => void;
  onEdit: (doc: UnifiedDocument) => void;
  onDelete: (doc: UnifiedDocument) => void;
  onDeleteLegacy: (doc: UnifiedDocument) => void;
  onSetReminder: (doc: UnifiedDocument) => void;
  onShare: (doc: UnifiedDocument) => void;
  onToggleTag: (tag: string) => void;
  /** Null when the document cannot be filed (legacy, not yet adopted). */
  onMoveToFolder: (() => void) | null;
  /** Documents' "Add to calendar" (calendar.event-documents); null hides it. */
  onAddToCalendar?: (() => void) | null;
  /** Null when the reminder's task can't be opened (Tasks off). */
  onOpenReminder: ((taskId: string) => void) | null;
  onOpenLink: (link: Pick<DocumentLink, 'entity_type' | 'entity_id'>) => void;
  /** Starts select mode with this document ticked; absent where there is none. */
  onSelect?: (doc: UnifiedDocument) => void;
  /** Select mode: a tap or a hold ticks the row instead of opening it. */
  selecting?: boolean;
  selected?: boolean;
  /** The file is opening (its link is being fetched): the type tile shows a spinner. */
  opening?: boolean;
  onToggleSelect?: (doc: UnifiedDocument) => void;
}

function DocumentRowView({
  doc,
  costLinks,
  costNames,
  memberProfiles,
  reminderTaskId,
  onPreview,
  onDetails,
  onEdit,
  onDelete,
  onDeleteLegacy,
  onSetReminder,
  onShare,
  onToggleTag,
  onMoveToFolder,
  onAddToCalendar,
  onOpenReminder,
  onOpenLink,
  onSelect,
  selecting = false,
  selected = false,
  opening = false,
  onToggleSelect,
}: DocumentRowProps) {
  const [menuOpen, setMenuOpen] = React.useState(false);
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
  const night = material.scheme === 'dark';
  // Footer: who filed it and where it came from (core documentFooter, same on both apps).
  const footer = documentFooter(doc, (id) => memberLabel(id, memberProfiles), costNames);
  const holdFill = useHoldFill(LONG_PRESS_MS);
  // Set when a hold opened the menu, so the lift that ends the same press
  // never also opens the file.
  const heldRef = React.useRef(false);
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

  return (
    <ListItem
      // Docs sharing a cost sit next to each other; the order is the pairing,
      // so no coloured rail marks it (retired, Hearth §3).
      className={cn('items-start', band && 'pl-6')}
      // In select mode a tap or a hold ticks the row; the menu waits until
      // selecting ends.
      onPress={() => {
        if (heldRef.current) return;
        if (selecting) onToggleSelect?.(doc);
        else if (Date.now() - pressedAtRef.current <= TAP_MAX_MS) (onDetails ?? onPreview)(doc);
      }}
      // Legacy files get the same hold-to-edit menu: the screen adopts one into
      // the store the first time an action needs a store row.
      onLongPress={() => {
        heldRef.current = true;
        if (selecting) {
          onToggleSelect?.(doc);
          return;
        }
        haptics.commit();
        setMenuOpen(true);
      }}
      onPressIn={() => {
        heldRef.current = false;
        pressedAtRef.current = Date.now();
        if (!selecting) holdFill.start();
      }}
      onPressOut={selecting ? undefined : holdFill.stop}
      holdProgress={selecting ? undefined : holdFill.progress}
      accessibilityState={selecting ? { selected } : opening ? { busy: true } : undefined}
    >
      {band && (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: 7,
            top: 10,
            bottom: 12,
            width: 10,
            ...stickerStyle({ fill: DOCUMENT_EXPIRY_BAND_COLOR[band][night ? 'night' : 'day'], line: 2, drop: [2, 2], shape: 6 }, night),
          }}
        />
      )}
      <ListItemLeading>
        {/* Select mode swaps the type tile for its tick, same place and size
            as Costs' select mode. The tile wears the type's colour. */}
        {!selecting && !opening ? (
          <LeadingTile hue={documentTypeHue(doc.docType)} Icon={TypeGlyph} size="md" />
        ) : (
        <View className="h-9 w-9 items-center justify-center rounded-xl bg-muted">
          {selecting ? (
            <View
              className={cn(
                'h-5 w-5 items-center justify-center rounded-full border-2',
                selected ? 'border-primary bg-primary' : 'border-muted-foreground/40'
              )}
            >
              {selected && <Check size={12} className="text-primary-foreground" />}
            </View>
          ) : (
            <ActivityIndicator size="small" accessibilityLabel="Opening" />
          )}
        </View>
        )}
      </ListItemLeading>
      <ListItemContent className="gap-0.5">
        <ListItemTitle>
          {doc.title || doc.filename}
          {suggested && (
            <Text accessibilityLabel="Has a suggestion" className="text-muted-foreground">
              {' \u2022'}
            </Text>
          )}
        </ListItemTitle>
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
          <PortalChipRow chips={portalChips} className="mt-1" overflowTitle="Document" />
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
            onPress={() => setMenuOpen(true)}
            hitSlop={6}
            accessibilityLabel="More actions"
            accessibilityRole="button"
            className="-mr-1.5 -mt-1 h-9 w-9 items-center justify-center rounded-full"
          >
            <MoreHorizontal size={16} className="text-muted-foreground" />
          </Pressable>
        </ListItemTrailing>
      )}

      <BottomSheet open={menuOpen} onOpenChange={setMenuOpen} className="pb-2">
        <View className="flex-row items-center gap-2.5 border-b border-border px-4 pb-3">
          <TypeGlyph size={18} className="shrink-0 text-muted-foreground" />
          <Text numberOfLines={1} className="flex-1 text-body font-medium text-foreground">
            {doc.title || doc.filename}
          </Text>
        </View>
        <ListGroup className="mx-1.5 mt-1.5 border-0 bg-transparent">
          {suggested && (
            <ListItem onPress={() => { setMenuOpen(false); suggested.open(); }}>
              <ListItemLeading><Sparkles size={16} className="text-foreground" /></ListItemLeading>
              <ListItemTitle>{suggested.label}</ListItemTitle>
            </ListItem>
          )}
          {onSelect && (
            <ListItem onPress={() => { setMenuOpen(false); onSelect(doc); }}>
              <ListItemLeading><ListChecks size={16} className="text-foreground" /></ListItemLeading>
              <ListItemTitle>Select</ListItemTitle>
            </ListItem>
          )}
          <ListItem onPress={() => { setMenuOpen(false); onEdit(doc); }}>
            <ListItemLeading><Pencil size={16} className="text-foreground" /></ListItemLeading>
            <ListItemTitle>Edit details</ListItemTitle>
          </ListItem>
          {!reminderTaskId && (
            <ListItem onPress={() => { setMenuOpen(false); onSetReminder(doc); }}>
              <ListItemLeading><CalendarClock size={16} className="text-foreground" /></ListItemLeading>
              <ListItemTitle>Set reminder</ListItemTitle>
            </ListItem>
          )}
          {onMoveToFolder && (
            <ListItem onPress={() => { setMenuOpen(false); onMoveToFolder(); }}>
              <ListItemLeading><FolderInput size={16} className="text-foreground" /></ListItemLeading>
              <ListItemTitle>Move to folder</ListItemTitle>
            </ListItem>
          )}
          {onAddToCalendar && (
            <ListItem onPress={() => { setMenuOpen(false); onAddToCalendar(); }}>
              <ListItemLeading><CalendarPlus size={16} className="text-foreground" /></ListItemLeading>
              <ListItemTitle>Add to calendar</ListItemTitle>
            </ListItem>
          )}
          <ListItem onPress={() => { setMenuOpen(false); onShare(doc); }}>
            <ListItemLeading><Share2 size={16} className="text-foreground" /></ListItemLeading>
            <ListItemTitle>Share</ListItemTitle>
          </ListItem>
          <ListItem onPress={() => { setMenuOpen(false); onPreview(doc); }}>
            <ListItemLeading><Eye size={16} className="text-foreground" /></ListItemLeading>
            <ListItemTitle>Preview</ListItemTitle>
          </ListItem>
          <View className="my-1 h-px bg-border" />
          <ListItem onPress={() => { setMenuOpen(false); (doc.storeId ? onDelete : onDeleteLegacy)(doc); }}>
            <ListItemLeading><Trash2 size={16} className="text-destructive" /></ListItemLeading>
            <ListItemTitle className="text-destructive">Delete</ListItemTitle>
          </ListItem>
        </ListGroup>
      </BottomSheet>
    </ListItem>
  );
}

/** Draws again only when its own document changes (ui memoRow), not on every render of the list around it. */
export const DocumentRow = memoRow(DocumentRowView);
