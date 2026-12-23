'use client';

// Cars (HOUP-873): the household's cars, on the shared list page
// (RecordListPage). A tap opens the car's page (CarSheet, Guy's pick assets B).
// What the page shows and changes comes from core (packages/core/src/modules/cars/).
// Native twin: apps/mobile/src/app/(tabs)/cars/index.tsx.
import { Suspense } from 'react';
import { CARS_LIST, useCars, useRecordList } from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { RecordListPage } from '@/components/record-list-page';
import { CarSheet } from '@/components/cars/car-sheet';
import { CarFormSheet } from '@/components/cars/car-form-sheet';

// useSearchParams (in useOpenLink) needs a Suspense boundary for the static build.
export default function CarsPage() {
  return (
    <Suspense fallback={null}>
      <CarsScreen />
    </Suspense>
  );
}

function CarsScreen() {
  const { group, currentUserId } = useDataCache();
  const cars = useCars(group?.id, currentUserId);
  const list = useRecordList(cars, { openAdded: true });
  const { sheet, form } = list;
  return (
    <RecordListPage kind={CARS_LIST} loaded={cars.loaded} items={cars.items} list={list}>
      <CarSheet
        // A fresh sheet per car: no open picker carries over.
        key={sheet.item?.id ?? 'none'}
        open={sheet.open}
        onOpenChange={(next) => !next && sheet.close()}
        groupId={group?.id ?? ''}
        currentUserId={currentUserId}
        car={sheet.item}
        onEdit={list.edit}
      />
      <CarFormSheet
        isOpen={form.open}
        onClose={form.close}
        car={form.item}
        onSave={form.save}
        onDelete={form.remove}
      />
    </RecordListPage>
  );
}
