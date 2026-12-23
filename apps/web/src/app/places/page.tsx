'use client';

// Places (HOUP-836): flats and houses the household pays for or is paid for,
// on the shared list page (RecordListPage). A tap opens the place's page
// (PlaceSheet, Guy's pick place A). What the page shows and changes comes from
// core (packages/core/src/modules/places/).
// Native twin: apps/mobile/src/app/(tabs)/places/index.tsx.
import { Suspense } from 'react';
import { PLACES_LIST, usePlaces, useRecordList } from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { RecordListPage } from '@/components/record-list-page';
import { PlaceSheet } from '@/components/places/place-sheet';
import { PlaceFormSheet } from '@/components/places/place-form-sheet';

// useSearchParams (in useOpenLink) needs a Suspense boundary for the static build.
export default function PlacesPage() {
  return (
    <Suspense fallback={null}>
      <PlacesScreen />
    </Suspense>
  );
}

function PlacesScreen() {
  const { group, currentUserId } = useDataCache();
  const places = usePlaces(group?.id, currentUserId);
  const list = useRecordList(places, { openAdded: true });
  const { sheet, form } = list;
  return (
    <RecordListPage kind={PLACES_LIST} loaded={places.loaded} items={places.items} list={list}>
      <PlaceSheet
        // A fresh sheet per place: no picked month or open picker carries over.
        key={sheet.item?.id ?? 'none'}
        open={sheet.open}
        onOpenChange={(next) => !next && sheet.close()}
        groupId={group?.id ?? ''}
        currentUserId={currentUserId}
        place={sheet.item}
        onEdit={list.edit}
        onRole={(place, role) => places.update(place.id, { role })}
      />
      <PlaceFormSheet
        isOpen={form.open}
        onClose={form.close}
        place={form.item}
        onSave={form.save}
        onDelete={form.remove}
      />
    </RecordListPage>
  );
}
