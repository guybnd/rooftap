'use client';

import {
  type SetupItem,
  type SetupStore,
  SETUP_STATUS_LABEL,
  currencySymbol,
  SETUP_STATUS_OPTIONS,
  useSetupItemForm,
} from '@homeup/core';
import { StoreSelect } from '@/components/store-select';
import { ItemFormSheet, FormSection, FieldRow, DetailsDisclosure } from '@/components/ui/item-form-sheet';
import { DragNumberField } from '@/components/ui/drag-number-field';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { PrioritySlider } from '@/components/ui/priority-slider';
import { SearchablePicker } from '@/components/ui/searchable-picker';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { STATUS_TEXT } from './setup-status';
import { sectionIconFor } from '@/lib/section-icons';

// Hearth v2 (E1): the sheet header wears the section's identity tile.
const SETUP_SECTION = { id: 'setup', Icon: sectionIconFor('setup') };

interface SetupItemModalProps {
  isOpen: boolean;
  item?: SetupItem;
  groupId: string;
  existingRooms?: string[];
  stores?: SetupStore[];
  defaultRoom?: string;
  onClose: () => void;
  onSave: (item: SetupItem) => void;
  onDelete?: (itemId: string) => void;
  onStoreCreated?: (store: SetupStore) => void;
}


export function SetupItemModal({ isOpen, item, groupId, existingRooms = [], stores = [], defaultRoom = '', onClose, onSave, onDelete, onStoreCreated }: SetupItemModalProps) {
  const { form, set, setNewRoom, roomOptions, canSubmit, submit } = useSetupItemForm({ open: isOpen, item, groupId, rooms: existingRooms, defaultRoom, onSave, onClose });

  const handleDelete = () => {
    if (!item?.id || !onDelete) return;
    onDelete(item.id);
    onClose();
  };

  return (
    <ItemFormSheet
      section={SETUP_SECTION}
      isOpen={isOpen}
      onClose={onClose}
      title={item ? 'Edit item' : 'Add setup item'}
      previewContent={
        item ? (
          <>
            <span className="min-w-0 flex-1 truncate font-heading text-base font-semibold text-foreground">
              {form.name || 'Untitled item'}
            </span>
            {/* E1: one caption of facts, room · status. H2: the status is a
                tinted word, not a filled resting-state pill. */}
            <span className="flex min-w-0 shrink-0 items-center text-xs text-muted-foreground">
              {form.room && (
                <>
                  <span className="max-w-24 truncate">{form.room}</span>
                  <span aria-hidden className="px-1">·</span>
                </>
              )}
              <span className={cn('font-medium', STATUS_TEXT[form.status])}>{SETUP_STATUS_LABEL[form.status]}</span>
            </span>
          </>
        ) : undefined
      }
      onSubmit={submit}
      canSubmit={canSubmit}
      onDelete={item && onDelete ? handleDelete : undefined}
      deleteConfirmTitle="Delete this item?"
    >
      <FormSection>
        <FieldRow label="Name" htmlFor="setup-name" required>
          <Input
            id="setup-name"
            autoFocus
            value={form.name}
            onChange={(e) => set({ name: e.target.value })}
            placeholder="e.g., King bed frame"
          />
        </FieldRow>

        {/* Room — a single room per item; a new room can be created inline. */}
        <FieldRow
          label="Room"
          required
          action={
            form.newRoom ? (
              <button
                type="button"
                onClick={() => {
                  setNewRoom(false);
                }}
                className="text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                Choose existing
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setNewRoom(true);
                }}
                className="text-xs font-medium text-primary hover:underline"
              >
                + New room
              </button>
            )
          }
        >
          {form.newRoom ? (
            <Input
              autoFocus
              value={form.room}
              onChange={(e) => set({ room: e.target.value })}
              placeholder="New room name"
            />
          ) : (
            <SearchablePicker
              options={roomOptions}
              value={form.room || null}
              onChange={(room) => set({ room })}
              placeholder="Select a room…"
              searchPlaceholder="Search rooms…"
              ariaLabel="Room"
            />
          )}
        </FieldRow>

        <FieldRow label="Status">
          <SegmentedControl
            options={SETUP_STATUS_OPTIONS}
            value={form.status}
            onChange={(status) => set({ status })}
            wrap
            size="sm"
            ariaLabel="Status"
          />
        </FieldRow>

        <FieldRow label="Priority">
          <PrioritySlider
            value={form.priority}
            onChange={(priority) => set({ priority })}
            ariaLabel="Priority"
          />
        </FieldRow>
      </FormSection>

      <DetailsDisclosure count={5}>
        <FormSection title="Purchase">
          <div className="grid grid-cols-2 gap-3">
            <FieldRow label="Est. price">
              <DragNumberField
                value={form.est_price}
                onChange={(est_price) => set({ est_price })}
                step={1}
                min={0}
                precision={2}
                prefix={currencySymbol()}
                placeholder="0.00"
                ariaLabel="Estimated price"
              />
            </FieldRow>
            <FieldRow label="Actual price">
              <DragNumberField
                value={form.actual_price}
                onChange={(actual_price) => set({ actual_price })}
                step={1}
                min={0}
                precision={2}
                prefix={currencySymbol()}
                placeholder="0.00"
                ariaLabel="Actual price"
              />
            </FieldRow>
          </div>

          <FieldRow label="Store">
            <StoreSelect
              groupId={groupId}
              value={form.store_id}
              stores={stores}
              variant="full"
              onChange={(storeId) => set({ store_id: storeId })}
              onStoreCreated={onStoreCreated}
            />
          </FieldRow>

          <FieldRow label="URL">
            <Input
              type="url"
              value={form.url}
              onChange={(e) => set({ url: e.target.value })}
              placeholder="https://..."
            />
          </FieldRow>
        </FormSection>

        <FormSection>
          <FieldRow label="Notes">
            <textarea
              value={form.notes}
              onChange={(e) => set({ notes: e.target.value })}
              className="w-full rounded-lg border border-input bg-background px-2.5 py-2 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 placeholder:text-muted-foreground"
              placeholder="Any additional details..."
              rows={3}
            />
          </FieldRow>
        </FormSection>
      </DetailsDisclosure>
    </ItemFormSheet>
  );
}
