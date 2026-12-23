// HOUP-434: add or edit a Shopper item (Hearth E1-E4, the pull-up editor).
// What it is, the words to search for, a target price that raises the
// alert, the budget, and when it's needed by. Prices are found by the server
// after save. The web form's `<input type="date">` is DatePicker here,
// since this sheet is itself a BottomSheet and can't nest another.
// Web twin: apps/web/src/app/shopper/want-form-sheet.tsx.
import * as React from 'react';
import { View } from 'react-native';
import { ShoppingBag } from '@homeup/ui/src/icons';
import {
  Button,
  ItemFormSheet,
  FormSection,
  FieldRow,
  Input,
  SegmentedControl,
  DatePicker,
  Text,
} from '@homeup/ui';
import {
  type ShopperWant,
  useWantForm,
} from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { KeepFromField } from './keep-from-field';

const SHOPPER_SECTION = { id: 'shopper', Icon: ShoppingBag };

export function WantFormSheet({
  open,
  onOpenChange,
  want,
  groupId,
  currency,
  onSave,
  onDelete,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Edit this one; omit to add. */
  want?: ShopperWant;
  groupId: string;
  currency: string;
  onSave: (want: ShopperWant, isNew: boolean) => void;
  onDelete?: (want: ShopperWant) => void;
}) {
  const { memberProfiles } = useDataCache();
  const { form, set, symbol, kept, statusOptions, canSubmit, submit } = useWantForm({ open, want, groupId, currency, memberProfiles, onSave, onClose: () => onOpenChange(false) });

  return (
    <ItemFormSheet
      open={open}
      onOpenChange={onOpenChange}
      section={SHOPPER_SECTION}
      title={want ? 'Edit item' : 'Add something to buy'}
      onSubmit={submit}
      submitLabel={want ? 'Save' : 'Add'}
      canSubmit={canSubmit}
      onDelete={want && onDelete ? () => onDelete(want) : undefined}
      deleteLabel="Delete item"
      deleteConfirmTitle={want ? `Delete "${want.title}"?` : undefined}
      deleteConfirmMessage="Its price history goes with it."
    >
      <FormSection>
        <FieldRow label="What is it" required>
          <Input autoFocus={!want} value={form.title} onChangeText={(title) => set({ title })} placeholder="Sony Bravia 7, 65 inch" maxLength={120} />
        </FieldRow>
        <FieldRow label="Search for" hint="The model or words stores use. Leave blank to search the name.">
          <Input value={form.query} onChangeText={(query) => set({ query })} placeholder="K-65XR70" maxLength={160} />
        </FieldRow>
        <View className="flex-row gap-2">
          <FieldRow label="Tell me under" className="flex-1">
            <Input keyboardType="decimal-pad" value={form.target} onChangeText={(target) => set({ target })} placeholder={`${symbol}1,700`} />
          </FieldRow>
          <FieldRow label="Budget" className="flex-1">
            <Input keyboardType="decimal-pad" value={form.budget} onChangeText={(budget) => set({ budget })} placeholder={`${symbol}2,000`} />
          </FieldRow>
        </View>
        <FieldRow
          label="Need it by"
          action={form.needBy !== '' && <Button size="xs" variant="ghost" onPress={() => set({ needBy: '' })}>Clear</Button>}
        >
          <DatePicker value={form.needBy} onChange={(needBy) => set({ needBy })} emptyLabel="Any time" />
        </FieldRow>
        <FieldRow label="Status">
          <SegmentedControl
            accessibilityLabel="Status"
            value={form.status}
            onChange={(status) => set({ status })}
            options={statusOptions}
          />
        </FieldRow>
        <FieldRow label="Notes">
          <Input value={form.notes} onChangeText={(notes) => set({ notes })} placeholder="Optional" multiline numberOfLines={2} />
        </FieldRow>
        {!!kept && <Text className="text-xs text-muted-foreground">{kept}</Text>}
      </FormSection>
      {!want && <KeepFromField value={form.hiddenFrom} onChange={(hiddenFrom) => set({ hiddenFrom })} />}
    </ItemFormSheet>
  );
}
