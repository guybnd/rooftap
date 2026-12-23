// Places (HOUP-836): flats and houses the household pays for or is paid for,
// on the shared list page (RecordListPage). A tap opens the place's page
// (PlaceSheet, Guy's pick place A). What the page shows and changes comes from
// core (packages/core/src/modules/places/).
// Web twin: apps/web/src/app/places/page.tsx.
import { PLACES_LIST, usePlaces, useRecordList } from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { RecordListPage } from '@/components/record-list-page';
import { PlaceSheet } from '@/components/places/place-sheet';
import { PlaceFormSheet } from '@/components/places/place-form-sheet';

export default function PlacesScreen() {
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
        open={form.open}
        onOpenChange={(next) => !next && form.close()}
        place={form.item}
        region={group?.region}
        usedCountries={places.items.map((p) => p.country)}
        onSave={form.save}
        onDelete={form.remove}
      />
    </RecordListPage>
  );
}
