'use client';

// Cars (HOUP-873): the household's cars. The Hero is how many (H1); under
// it, the cars as shared line items. A tap opens the car's page (CarSheet,
// Guy's pick assets B), a right-click its row menu (Hearth §13.7). What the
// screen shows and changes comes from core (packages/core/src/modules/cars/),
// so this file only binds it.
// Native twin: apps/mobile/src/app/(tabs)/cars/index.tsx.
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { LoadingPage } from "@/components/ui/page-loading";
import { Plus, Car as CarIcon } from "@/components/ui/icons";
import { carMeta, carRowMenu, carsLede, useCars, type Car, pageReady } from '@homeup/core';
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
import { CarSheet } from '@/components/cars/car-sheet';
import { CarFormSheet } from '@/components/cars/car-form-sheet';

// useSearchParams needs a Suspense boundary for the static build.
export default function CarsPage() {
  return (
    <Suspense fallback={null}>
      <CarsScreen />
    </Suspense>
  );
}

function CarsScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const { group, currentUserId, isOnline, loading } = useDataCache();
  const api = useCars(group?.id, currentUserId);
  const wide = useWideLayout();
  const [openId, setOpenId] = useState<string | null>(null);
  const [form, setForm] = useState<{ car: Car | null } | null>(null);

  // A deep link from search or a contact (/cars?open=<id>) opens its car, once per link.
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
      router.replace('/cars');
    }
  };

  if (loading || !pageReady(api.loaded, api.items)) return <LoadingPage />;
  if (!group) return <div className="p-6 text-muted-foreground">No group selected</div>;

  const lede = carsLede(api.items);
  const open = api.items.find((p) => p.id === openId) ?? null;
  const remove = (p: Car) => toastUndoAction(`Deleted ${p.name}`, api.remove(p.id));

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
              onClick={() => setForm({ car: null })}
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
          icon={CarIcon}
          title="No cars yet"
          description="Add a car, then link its rego paper, policy, mechanic, care jobs and cost lines."
          action={{ label: 'Add a car', onClick: () => setForm({ car: null }), icon: <Plus className="h-4 w-4" /> }}
        />
      ) : (
        <ListGroup>
          {api.items.map((p) => (
            <CarsRow key={p.id} car={p} onOpen={() => setOpenId(p.id)} onEdit={() => setForm({ car: p })} onDelete={() => remove(p)} />
          ))}
        </ListGroup>
      )}

      <CarSheet
        // A fresh sheet per car: no open picker carries over.
        key={open?.id ?? 'none'}
        open={!!open && !form}
        onOpenChange={(next) => !next && close()}
        groupId={group.id}
        currentUserId={currentUserId}
        car={open}
        onEdit={(p) => setForm({ car: p })}
      />
      <CarFormSheet
        isOpen={!!form}
        onClose={() => setForm(null)}
        car={form?.car ?? null}
        onSave={(input) => {
          if (form?.car) api.update(form.car.id, input);
          else {
            const id = api.add(input);
            if (id) setOpenId(id);
          }
        }}
        onDelete={
          form?.car
            ? () => {
                const p = form.car!;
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

function CarsRow({ car, onOpen, onEdit, onDelete }: { car: Car; onOpen: () => void; onEdit: () => void; onDelete: () => void }) {
  const rowMenu = useRowContextMenu(() => carRowMenu(car, { onOpen, onEdit, onDelete }));
  return (
    <ListItem asChild className="cursor-pointer">
      <button type="button" onClick={onOpen} onContextMenu={rowMenu.onContextMenu}>
        <ListItemLeading>
          <LeadingTile sectionId="cars" Icon={CarIcon} size="sm" />
        </ListItemLeading>
        <ListItemContent>
          <ListItemTitle>{car.name}</ListItemTitle>
          {carMeta(car) && <ListItemMeta>{carMeta(car)}</ListItemMeta>}
        </ListItemContent>
        {rowMenu.menu}
      </button>
    </ListItem>
  );
}
