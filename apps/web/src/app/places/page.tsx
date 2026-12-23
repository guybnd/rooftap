'use client';

// Places (HOUP-836): flats and houses the household pays for or is paid for.
// The Hero is how many (H1); under it, the places as shared line items. A tap
// opens the place's page (PlaceSheet, Guy's pick place A), a right-click its
// row menu (Hearth §13.7). What the screen shows and changes comes from core
// (packages/core/src/modules/places/), so this file only binds it.
// Native twin: apps/mobile/src/app/(tabs)/places/index.tsx.
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { LoadingPage } from "@/components/ui/page-loading";
import { Plus, House } from "@/components/ui/icons";
import { placeMeta, placeRowMenu, placesLede, usePlaces, type Place, pageReady } from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { HeroLede } from '@/components/ui/hero-lede';
import { ListGroup, ListItem, ListItemContent, ListItemLeading, ListItemMeta, ListItemTitle } from '@/components/ui/list-item';
import { LeadingTile } from '@/components/ui/leading-tile';
import { EmptyState } from '@/components/ui/empty-state';
import { OfflineHint } from '@/components/offline-hint';
import { useRowContextMenu } from '@/components/ui/row-context-menu';
import { toastUndoAction } from '@/lib/undo-toast';
import { useWideLayout } from '@/lib/desktop-layout';
import { cn } from '@/lib/utils';
import { PlaceSheet } from '@/components/places/place-sheet';
import { PlaceFormSheet } from '@/components/places/place-form-sheet';

// useSearchParams needs a Suspense boundary for the static build.
export default function PlacesPage() {
  return (
    <Suspense fallback={null}>
      <PlacesScreen />
    </Suspense>
  );
}

function PlacesScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const { group, currentUserId, isOnline, loading } = useDataCache();
  const api = usePlaces(group?.id, currentUserId);
  const wide = useWideLayout();
  const [openId, setOpenId] = useState<string | null>(null);
  const [form, setForm] = useState<{ place: Place | null } | null>(null);

  // A deep link from search or a contact (/places?open=<id>) opens its place, once per link.
  const linked = params.get('open');
  const [openedLink, setOpenedLink] = useState<string | null>(null);
  useEffect(() => {
    if (!linked || openedLink === linked) return;
    setOpenedLink(linked);
    setOpenId(linked);
  }, [linked, openedLink]);
  const close = () => {
    setOpenId(null);
    if (linked) {
      setOpenedLink(null);
      router.replace('/places');
    }
  };

  if (loading || !pageReady(api.loaded, api.items)) return <LoadingPage />;
  if (!group) return <div className="p-6 text-muted-foreground">No group selected</div>;

  const lede = placesLede(api.items);
  const open = api.items.find((p) => p.id === openId) ?? null;
  const remove = (p: Place) => toastUndoAction(`Deleted ${p.name}`, api.remove(p.id));

  return (
    <div className={cn('mx-auto space-y-4 p-4 md:p-6 pb-24', wide ? 'max-w-[1400px] lg:px-8' : 'max-w-3xl')}>
      <HeroLede
        layout="inline"
        value={lede.value}
        label={lede.label}
        caption={lede.caption}
        trailing={
          <>
            {!isOnline && <OfflineHint />}
            <button
              type="button"
              onClick={() => setForm({ place: null })}
              className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-sm font-medium text-primary-foreground hover:bg-primary/80"
            >
              <Plus className="h-4 w-4" />
              Add
            </button>
          </>
        }
      />

      {api.items.length === 0 ? (
        <EmptyState
          icon={House}
          title="No places yet"
          description="Add a flat you let out or a place you rent, then assign its rent, lease, policies and contacts."
          action={{ label: 'Add a place', onClick: () => setForm({ place: null }), icon: <Plus className="h-4 w-4" /> }}
        />
      ) : (
        <ListGroup>
          {api.items.map((p) => (
            <PlacesRow key={p.id} place={p} onOpen={() => setOpenId(p.id)} onEdit={() => setForm({ place: p })} onDelete={() => remove(p)} />
          ))}
        </ListGroup>
      )}

      <PlaceSheet
        // A fresh sheet per place: no picked month or open picker carries over.
        key={open?.id ?? 'none'}
        open={!!open && !form}
        onOpenChange={(next) => !next && close()}
        groupId={group.id}
        currentUserId={currentUserId}
        place={open}
        onEdit={(p) => setForm({ place: p })}
        onRole={(p, role) => api.update(p.id, { role })}
      />
      <PlaceFormSheet
        isOpen={!!form}
        onClose={() => setForm(null)}
        place={form?.place ?? null}
        onSave={(input) => {
          if (form?.place) api.update(form.place.id, input);
          else {
            const id = api.add(input);
            if (id) setOpenId(id);
          }
        }}
        onDelete={
          form?.place
            ? () => {
                const p = form.place!;
                setForm(null);
                setOpenId(null);
                remove(p);
              }
            : undefined
        }
      />
    </div>
  );
}

function PlacesRow({ place, onOpen, onEdit, onDelete }: { place: Place; onOpen: () => void; onEdit: () => void; onDelete: () => void }) {
  const rowMenu = useRowContextMenu(() => placeRowMenu(place, { onOpen, onEdit, onDelete }));
  return (
    <ListItem asChild className="cursor-pointer">
      <button type="button" onClick={onOpen} onContextMenu={rowMenu.onContextMenu}>
        <ListItemLeading>
          <LeadingTile sectionId="places" Icon={House} size="sm" />
        </ListItemLeading>
        <ListItemContent>
          <ListItemTitle>{place.name}</ListItemTitle>
          <ListItemMeta>{placeMeta(place)}</ListItemMeta>
        </ListItemContent>
        {rowMenu.menu}
      </button>
    </ListItem>
  );
}
