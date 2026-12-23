// A page that is one list of records: Cars, Places, Contacts. The Hero is how
// many (H1); under it the records as shared line items. A tap opens the
// record's own page, a long press its row menu (Hearth §13.7). What it says
// is core RecordListKind, what it does core useRecordList.
// Web twin: apps/web/src/components/record-list-page.tsx.
import * as React from 'react';
import { pageReady, type NamedRecord, type RecordList, type RecordListKind } from '@homeup/core';
import {
  Button,
  EmptyState,
  LeadingTile,
  ListGroup,
  ListItem,
  ListItemContent,
  ListItemLeading,
  ListItemMeta,
  ListItemTitle,
  ListItemTrailing,
  LoadingPage,
  OfflineNote,
  PageHead,
  ScreenBackground,
  Text,
  useRowMenuSheet,
} from '@homeup/ui';
import { Lock, Plus } from '@homeup/ui/src/icons';
import { PageScroll } from '@/components/page-scroll';
import { useDataCache } from '@/lib/data-cache';
import { useOpenLink } from '@/lib/use-open-link';
import { sectionIconFor } from '@/lib/section-icons';
import { NoGroupScreen } from '@/components/no-group-screen';

export function RecordListPage<T extends NamedRecord>({
  kind,
  loaded,
  items,
  list,
  children,
}: {
  kind: RecordListKind<T>;
  loaded: boolean;
  items: readonly T[];
  list: RecordList<T>;
  /** The record's page and its form. */
  children: React.ReactNode;
}) {
  const { group, loading } = useDataCache();
  // A link from search or another page: ?open=<id>.
  useOpenLink('open', list.openId);
  const rowMenu = useRowMenuSheet();
  if (loading || !pageReady(loaded, items)) {
    return <LoadingPage />;
  }
  if (!group) return <NoGroupScreen />;

  const Icon = sectionIconFor(kind.sectionId);
  return (
    <ScreenBackground>
      <PageScroll
        head={
          <PageHead
            title={kind.title}
            actions={
              <>
                <OfflineNote />
                <Button size="sm" onPress={list.addNew}>
                  <Plus size={14} className="text-primary-foreground" />
                  <Text className="text-sm font-medium text-primary-foreground">Add</Text>
                </Button>
              </>
            }
            {...kind.lede(items)}
          />
        }
        contentContainerStyle={{ paddingBottom: 32, gap: 16 }}
      >
        {items.length === 0 ? (
          <EmptyState
            icon={Icon}
            title={kind.empty.title}
            description={kind.empty.description}
            action={{ label: kind.empty.add, onPress: list.addNew, icon: <Plus size={14} className="text-primary-foreground" /> }}
          />
        ) : (
          <ListGroup>
            {items.map((item) => {
              const meta = kind.meta(item);
              return (
                <ListItem
                  key={item.id}
                  accessibilityRole="button"
                  onPress={() => list.openItem(item)}
                  onLongPress={() => rowMenu.open(kind.menu(item, list.handlers(item)))}
                >
                  <ListItemLeading>
                    <LeadingTile sectionId={kind.sectionId} Icon={Icon} size="sm" />
                  </ListItemLeading>
                  <ListItemContent>
                    <ListItemTitle>{item.name}</ListItemTitle>
                    {meta ? (
                      <ListItemMeta>
                        <Text numberOfLines={1} className="text-caption text-muted-foreground">
                          {meta}
                        </Text>
                      </ListItemMeta>
                    ) : null}
                  </ListItemContent>
                  {kind.isPrivate?.(item) ? (
                    <ListItemTrailing>
                      <Lock size={14} className="text-muted-foreground" accessibilityLabel="Just me" />
                    </ListItemTrailing>
                  ) : null}
                </ListItem>
              );
            })}
          </ListGroup>
        )}
      </PageScroll>
      {rowMenu.sheet}
      {children}
    </ScreenBackground>
  );
}
