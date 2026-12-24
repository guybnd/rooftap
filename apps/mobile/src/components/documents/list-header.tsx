import * as React from 'react';
import { Pressable, View } from 'react-native';
import { ArrowUpDown, MoreHorizontal, Plus, X } from '@homeup/ui/src/icons';
import { AskRow, Text, Button, FoldChevron, SectionSearchBar, SegmentedControl, cn, PageHead } from '@homeup/ui';
import { FolderPath, NewFolderButton } from '@/components/documents/folder-ui';
import { docTypeLabel, MY_FILES_VIEW, type DocumentFolder, PRESETS, sameSet, TYPE_FILTERS, type DocType } from '@homeup/core';

export type ExpiryFilter = 'all' | 'soon' | 'expired';

export const EXPIRY_OPTIONS: { value: ExpiryFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'soon', label: 'Expiring' },
  { value: 'expired', label: 'Expired' },
];

/** A filter chip: ~32px to the eye, hit slop takes the touch target to 44px (F). */
export function FilterChip({
  active,
  onPress,
  children,
  accessibilityLabel,
  expanded,
}: {
  active: boolean;
  onPress: () => void;
  children: React.ReactNode;
  accessibilityLabel?: string;
  /** Set for a disclosure chip instead of a toggle. */
  expanded?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={expanded === undefined ? { selected: active } : { expanded }}
      className={cn('min-h-8 flex-row items-center gap-1 rounded-full px-3', active ? 'bg-primary' : 'bg-muted')}
    >
      {children}
    </Pressable>
  );
}

export const chipText = (active: boolean) =>
  cn('text-xs font-medium', active ? 'text-primary-foreground' : 'text-muted-foreground');

export interface DocumentsHeadProps {
  /** The Hero lede: what the screen (or the open folder) holds; null until the first load lands, so it never flashes "0". */
  lede: { value: number; label: string; soon: number; expired: number } | null;
  onAddDocument: () => void;
  folders: DocumentFolder[];
  folderId: string | null;
  onNavigateFolder: (id: string | null) => void;
  onNewFolder: () => void;
  /** The open folder's menu (edit, move, delete); null at the top level. */
  onFolderMenu: (() => void) | null;
  browsing: boolean;
}

/**
 * The page's head (Hearth §11): the screen's name, or the path to the open folder, then what it holds (H1: every
 * document at the top level, "3 in Home" inside a folder). M1: "Add" lives here, not a floating button stacked over
 * the tab bar's capture FAB. While a search or filter spans the whole tree the path would lie, so it reads plain
 * "Documents" then.
 */
export function DocumentsHead({ lede, onAddDocument, folders, folderId, onNavigateFolder, onNewFolder, onFolderMenu, browsing }: DocumentsHeadProps) {
  return (
    <PageHead
      className="gap-3"
      title={<FolderPath folders={folders} folderId={browsing ? folderId : null} onNavigate={onNavigateFolder} />}
      actions={
        <>
          {browsing && onFolderMenu && (
            <Pressable onPress={onFolderMenu} hitSlop={6} accessibilityRole="button" accessibilityLabel="Folder actions" className="h-9 w-9 items-center justify-center rounded-full">
              <MoreHorizontal size={16} className="text-muted-foreground" />
            </Pressable>
          )}
          {browsing && folderId !== MY_FILES_VIEW && <NewFolderButton onPress={onNewFolder} />}
          <Button size="sm" hitSlop={4} onPress={onAddDocument} accessibilityLabel="Add document">
            <Plus size={14} className="text-primary-foreground" />
            <Text className="text-sm font-medium text-primary-foreground">Add</Text>
          </Button>
        </>
      }
      value={lede?.value}
      label={lede?.label}
      caption={
        lede && (lede.soon > 0 || lede.expired > 0) ? (
          <>
            {lede.soon > 0 && <Text className="text-caption text-warning">{lede.soon} expiring soon</Text>}
            {lede.soon > 0 && lede.expired > 0 && ' · '}
            {lede.expired > 0 && <Text className="text-caption text-destructive">{lede.expired} expired</Text>}
          </>
        ) : undefined
      }
    />
  );
}

export interface DocumentsListHeaderProps {
  /** Search and filters; hidden while there is nothing to filter. */
  showFilters: boolean;
  search: string;
  onSearchChange: (value: string) => void;
  /** Sends what is typed to the Assistant; null while it is off. */
  onAsk: ((text: string) => void) | null;
  expiryFilter: ExpiryFilter;
  onExpiryFilterChange: (value: ExpiryFilter) => void;
  sortLabel: string;
  onOpenSort: () => void;
  categoryFilters: Set<DocType>;
  typesOpen: boolean;
  onToggleTypes: () => void;
  onToggleCategory: (c: DocType) => void;
  onSelectPreset: (types: DocType[], active: boolean) => void;
  onClearFilters: () => void;
  tagFilters: string[];
  onToggleTagFilter: (t: string) => void;
}

/** HOUP-205: the documents filter/search cluster, hoisted into `FlashList`'s `ListHeaderComponent`
 * so it scrolls with content. Passed as a memoized element (never an inline closure) — see the
 * `listHeader` memo below — so its `SectionSearchBar` TextInput never remounts mid-type. */
export function DocumentsListHeader({
  showFilters,
  search,
  onSearchChange,
  onAsk,
  expiryFilter,
  onExpiryFilterChange,
  sortLabel,
  onOpenSort,
  categoryFilters,
  typesOpen,
  onToggleTypes,
  onToggleCategory,
  onSelectPreset,
  onClearFilters,
  tagFilters,
  onToggleTagFilter,
}: DocumentsListHeaderProps) {
  return (
    <View className="gap-3 pb-1">

      {/* Filters (H5), inset controls directly above the list they scope.
          With nothing filed yet there is nothing to filter, so they hide (H)
          and "Add" above stays the way in. */}
      {showFilters && (
        <>
          <SectionSearchBar value={search} onChange={onSearchChange} placeholder={onAsk ? 'Search or ask Rooftap' : 'Search documents…'} />
          {onAsk && <AskRow text={search} onAsk={onAsk} onClear={() => onSearchChange('')} />}

          {/* H5: the expiry filter is a recessed segmented track (one border
              level, H4); sort is a compact control beside it that opens a
              BottomSheet picker. */}
          {/* Audit pick nav C: one row. The expiry bar stays; every type sits
              behind one Type chip, and sort is a round icon. */}
          <View className="flex-row items-center gap-2">
            <SegmentedControl
              options={EXPIRY_OPTIONS}
              value={expiryFilter}
              onChange={onExpiryFilterChange}
              size="sm"
              accessibilityLabel="Filter by expiry"
              className="min-h-11 flex-1"
            />
            <FilterChip
              active={categoryFilters.size > 0}
              expanded={typesOpen}
              onPress={onToggleTypes}
              accessibilityLabel={categoryFilters.size > 0 ? `Type, ${categoryFilters.size} picked` : 'Type'}
            >
              <Text className={chipText(categoryFilters.size > 0)}>
                {categoryFilters.size > 0 ? `Type ${categoryFilters.size}` : 'Type'}
              </Text>
              <FoldChevron open={typesOpen} size={14} className={categoryFilters.size > 0 ? 'text-primary-foreground' : 'text-muted-foreground'} />
            </FilterChip>
            <Pressable
              onPress={onOpenSort}
              accessibilityRole="button"
              accessibilityLabel={`Sort documents, ${sortLabel}`}
              hitSlop={4}
              className="h-10 w-10 items-center justify-center rounded-full border border-border bg-card"
            >
              <ArrowUpDown size={16} className="text-foreground" />
            </Pressable>
          </View>

          {typesOpen && (
            <View className="flex-row flex-wrap gap-x-1.5 gap-y-3">
              {PRESETS.map((p) => {
                const active = sameSet(categoryFilters, p.types);
                return (
                  <FilterChip key={p.label} active={active} onPress={() => onSelectPreset(p.types, active)}>
                    <Text className={chipText(active)}>{p.label}</Text>
                  </FilterChip>
                );
              })}
              {(categoryFilters.size > 0 || tagFilters.length > 0) && (
                <Pressable onPress={onClearFilters} hitSlop={8} accessibilityRole="button" className="min-h-8 justify-center px-2">
                  <Text className="text-xs font-medium text-primary">Clear</Text>
                </Pressable>
              )}
            </View>
          )}
          {typesOpen && (
            <View className="flex-row flex-wrap gap-x-1.5 gap-y-3">
              {TYPE_FILTERS.map((t) => {
                const active = categoryFilters.has(t);
                return (
                  <FilterChip key={t} active={active} onPress={() => onToggleCategory(t)}>
                    <Text className={chipText(active)}>{docTypeLabel(t)}</Text>
                  </FilterChip>
                );
              })}
            </View>
          )}

          {tagFilters.length > 0 && (
            <View className="flex-row flex-wrap items-center gap-x-1.5 gap-y-3">
              {tagFilters.map((t) => (
                <FilterChip key={t} active onPress={() => onToggleTagFilter(t)} accessibilityLabel={`Remove tag filter ${t}`}>
                  <Text className={chipText(true)}>#{t}</Text>
                  <X size={12} className="text-primary-foreground" />
                </FilterChip>
              ))}
            </View>
          )}
        </>
      )}
    </View>
  );
}
