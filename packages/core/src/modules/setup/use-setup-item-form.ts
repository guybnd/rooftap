'use client';

// The Setup item sheet's logic, for both apps' sheets.

import { useMemo } from 'react';
import type { PickerOption, SetupItem } from '../../types';
import { liveRow, mergeEdit } from '../../data/edited-row';
import { setupItems$ } from '../../data/stores/setup-items-store';
import { useItemForm } from '../../hooks/use-item-form';
import { canSaveSetupItemForm, isNewSetupRoom, setupItemForm, setupItemFromForm, setupRoomOptions, type SetupItemForm } from './setup-item-form';

export function useSetupItemForm({
  open,
  item,
  groupId,
  rooms,
  defaultRoom = '',
  onSave,
  onClose,
}: {
  open: boolean;
  /** Edit this one; omit to add. */
  item?: SetupItem;
  groupId: string;
  /** The household's own rooms. */
  rooms: readonly string[];
  defaultRoom?: string;
  onSave: (item: SetupItem) => void;
  onClose: () => void;
}) {
  const { form, start, set, update } = useItemForm(open, () => ({
    ...setupItemForm(item, defaultRoom),
    // Typing a room's name rather than picking one.
    newRoom: isNewSetupRoom(item?.room, setupRoomOptions(rooms)),
  }));
  const roomOptions = useMemo<PickerOption[]>(() => setupRoomOptions(rooms).map((r) => ({ value: r, primary: r })), [rooms]);
  const canSubmit = canSaveSetupItemForm(form);
  return {
    form,
    set: set as (patch: Partial<SetupItemForm>) => void,
    roomOptions,
    /** Switches between picking a room and typing a new one; either way the room starts empty. */
    setNewRoom: (newRoom: boolean) => update((f) => ({ ...f, newRoom, room: '' })),
    canSubmit,
    submit: () => {
      if (!canSubmit) return;
      const live = item && liveRow(setupItems$, item);
      const row = ({ newRoom: _typed, ...fields }: typeof form) => setupItemFromForm(fields, live, groupId);
      onSave(live ? mergeEdit(live, row(start), row(form)) : row(form));
      onClose();
    },
  };
}
