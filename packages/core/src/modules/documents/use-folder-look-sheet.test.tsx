// @vitest-environment jsdom

// HOUP-1127: what the New folder and Edit folder sheet holds and what it saves.
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useFolderLookSheet, type FolderLookSheetProps } from './use-folder-look-sheet';

function open(over: Partial<FolderLookSheetProps> = {}) {
  const onSave = vi.fn();
  const onOpenChange = vi.fn();
  const { result } = renderHook(() => useFolderLookSheet({ open: true, folder: null, looks: true, onSave, onOpenChange, ...over }));
  return { sheet: () => result.current, onSave, onOpenChange };
}

describe('useFolderLookSheet', () => {
  it('gives a new folder the picture of its name until someone picks one', () => {
    const { sheet } = open();
    expect(sheet()).toMatchObject({ title: 'New folder', submitLabel: 'Create', automatic: true, canSave: false });
    act(() => sheet().change({ type: 'name', name: 'Rego and car' }));
    expect(sheet().face.icon).toBe('car');
    act(() => sheet().change({ type: 'icon', icon: 'gift' }));
    act(() => sheet().change({ type: 'name', name: 'Vet bills' }));
    expect(sheet()).toMatchObject({ automatic: false, face: { icon: 'gift' } });
    act(() => sheet().change({ type: 'automatic' }));
    expect(sheet()).toMatchObject({ automatic: true, face: { icon: 'pet' } });
  });

  it('offers the expiry switch on a folder that exists, on unless it was turned off (HOUP-1137)', () => {
    expect(open().sheet().expirySwitch).toBeNull();
    expect(open({ folder: { name: 'Car', shows_expiry: false } }).sheet().expirySwitch!.checked).toBe(false);
    const { sheet, onSave } = open({ folder: { name: 'Car' } });
    expect(sheet().expirySwitch).toMatchObject({ label: 'Show what expires next', checked: true });
    act(() => sheet().expirySwitch!.onChange(false));
    act(() => sheet().save());
    expect(onSave).toHaveBeenCalledWith({ showsExpiry: false });
  });

  it('saves a new folder whole, with its name trimmed', () => {
    const { sheet, onSave, onOpenChange } = open({ suggestedName: ' Trip ' });
    act(() => sheet().change({ type: 'colour', colour: 'mint' }));
    act(() => sheet().save());
    expect(onSave).toHaveBeenCalledWith({ name: 'Trip', icon: null, colour: 'mint', showsExpiry: true });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('saves once, however often Enter is pressed while the sheet closes', () => {
    const { sheet, onSave } = open({ suggestedName: 'Trip' });
    act(() => sheet().save());
    act(() => sheet().save());
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('saves only what changed on a folder that exists', () => {
    const { sheet, onSave } = open({ folder: { name: 'Car', icon: 'gift', color: 'pink' } });
    expect(sheet()).toMatchObject({ title: 'Edit folder', submitLabel: 'Save', face: { icon: 'gift', colour: 'pink' } });
    act(() => sheet().change({ type: 'colour', colour: 'cyan' }));
    act(() => sheet().save());
    expect(onSave).toHaveBeenCalledWith({ colour: 'cyan' });
  });

  it('closes without a save when nothing changed, and never saves a blank name', () => {
    const same = open({ folder: { name: 'Car', icon: null, color: null } });
    act(() => same.sheet().save());
    expect(same.onOpenChange).toHaveBeenCalledWith(false);
    expect(same.onSave).not.toHaveBeenCalled();

    const blank = open({ folder: { name: 'Car', icon: null, color: null } });
    act(() => blank.sheet().change({ type: 'name', name: '   ' }));
    act(() => blank.sheet().save());
    expect(blank.onOpenChange).not.toHaveBeenCalled();
    expect(blank.onSave).not.toHaveBeenCalled();
  });

  it('keeps one change function, so a memoised button never draws again for it', () => {
    const { sheet } = open();
    const first = sheet().change;
    act(() => sheet().change({ type: 'name', name: 'Home' }));
    expect(sheet().change).toBe(first);
  });
});
