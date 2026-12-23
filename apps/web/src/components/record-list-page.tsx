'use client';

// A page that is one list of records: Cars, Places, Contacts. The Hero is how
// many (H1); under it the records as shared line items. A tap opens the
// record's own page, a right-click its row menu (Hearth §13.7). What it says
// is core RecordListKind, what it does core useRecordList.
// Native twin: apps/mobile/src/components/record-list-page.tsx.
import type { ReactNode } from 'react';
import { pageReady, type NamedRecord, type RecordList, type RecordListKind, type RecordRowHandlers } from '@homeup/core';
import { Lock, Plus } from '@/components/ui/icons';
import { useDataCache } from '@/lib/data-cache';
import { useOpenLink } from '@/lib/use-open-link';
import { sectionIconFor } from '@/lib/section-icons';
import { PageHead } from '@/components/ui/page-head';
import { ListGroup, ListItem, ListItemContent, ListItemLeading, ListItemMeta, ListItemTitle, ListItemTrailing } from '@/components/ui/list-item';
import { LeadingTile } from '@/components/ui/leading-tile';
import { EmptyState } from '@/components/ui/empty-state';
import { LoadingPage } from '@/components/ui/page-loading';
import { OfflineNote } from '@/components/ui/offline-note';
import { useRowContextMenu } from '@/components/ui/row-context-menu';
import { useWideLayout } from '@/lib/desktop-layout';
import { cn } from '@/lib/utils';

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
  children: ReactNode;
}) {
  const { group, loading } = useDataCache();
  // A link from search or another page: ?open=<id>.
  useOpenLink('open', list.openId);
  const wide = useWideLayout();
  if (loading || !pageReady(loaded, items)) return <LoadingPage />;
  if (!group) return <div className="p-6 text-muted-foreground">No group selected</div>;

  return (
    <div className={cn('mx-auto space-y-4 p-4 md:p-6 pb-24', wide ? 'max-w-[1400px] lg:px-8' : 'max-w-3xl')}>
      <PageHead
        layout="inline"
        {...kind.lede(items)}
        actions={
          <>
            <OfflineNote />
            <button
              type="button"
              onClick={list.addNew}
              className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-sm font-medium text-primary-foreground hover:bg-primary/80"
            >
              <Plus className="h-4 w-4" />
              Add
            </button>
          </>
        }
      />
      {items.length === 0 ? (
        <EmptyState
          icon={sectionIconFor(kind.sectionId)}
          title={kind.empty.title}
          description={kind.empty.description}
          action={{ label: kind.empty.add, onClick: list.addNew, icon: <Plus className="h-4 w-4" /> }}
        />
      ) : (
        <ListGroup>
          {items.map((item) => (
            <RecordRow key={item.id} kind={kind} item={item} onOpen={() => list.openItem(item)} handlers={() => list.handlers(item)} />
          ))}
        </ListGroup>
      )}
      {children}
    </div>
  );
}

function RecordRow<T extends NamedRecord>({
  kind,
  item,
  onOpen,
  handlers,
}: {
  kind: RecordListKind<T>;
  item: T;
  onOpen: () => void;
  handlers: () => RecordRowHandlers;
}) {
  const rowMenu = useRowContextMenu(() => kind.menu(item, handlers()));
  const meta = kind.meta(item);
  return (
    <ListItem asChild className="cursor-pointer">
      <button type="button" onClick={onOpen} onContextMenu={rowMenu.onContextMenu}>
        <ListItemLeading>
          <LeadingTile sectionId={kind.sectionId} Icon={sectionIconFor(kind.sectionId)} size="sm" />
        </ListItemLeading>
        <ListItemContent>
          <ListItemTitle>{item.name}</ListItemTitle>
          {meta && <ListItemMeta>{meta}</ListItemMeta>}
        </ListItemContent>
        {kind.isPrivate?.(item) && (
          <ListItemTrailing>
            <Lock className="h-3.5 w-3.5 text-muted-foreground" aria-label="Just me" />
          </ListItemTrailing>
        )}
        {rowMenu.menu}
      </button>
    </ListItem>
  );
}
