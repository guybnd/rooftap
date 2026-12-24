// HOUP-1127 and HOUP-1128 on the phone: the folder card, and the sheet that
// changes a folder's picture and colour.
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { FOLDER_COLOURS, FOLDER_ICONS, FOLDER_ICON_LABELS, FOLDER_TONES, folderCards, folderFace, type DocumentFolder, type ThemeId } from '@homeup/core';

const { FolderCard, FolderLookSheet, ThemeProvider } = await import('@homeup/ui');

afterEach(cleanup);

const themes: ThemeId[] = ['pop-day', 'pop-night', 'graphite', 'ember-day'];

describe('the folder card', () => {
  it.each(themes)('says what it is and opens on a press (%s)', (themeId) => {
    const onPress = vi.fn();
    const r = render(
      <ThemeProvider themeId={themeId}>
        <FolderCard id="car" name="Car" line="4 files" filled {...folderFace({ name: 'Car' })} onPress={onPress} />
      </ThemeProvider>
    );
    fireEvent.click(r.getByLabelText('Car, folder, 4 files'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('two cards on the page', () => {
  it('open on a tap', async () => {
    const { FolderCardPair } = await import('@/components/documents/folder-ui');
    const onOpen = vi.fn();
    const onMenu = vi.fn();
    const pair = folderCards({ shown: [{ id: 'car', name: 'Car' } as DocumentFolder], folders: [], documents: [], myFiles: 1, today: '2026-12-24' });
    const r = render(
      <ThemeProvider themeId="pop-night">
        <FolderCardPair pair={pair} leavingKey={null} receivingId={null} onOpen={onOpen} onMenu={onMenu} />
      </ThemeProvider>
    );
    fireEvent.click(r.getByLabelText('Car, folder, Empty'));
    expect(onOpen).toHaveBeenCalledWith('car');
    expect(onMenu).not.toHaveBeenCalled();
  });

  it('leave the hold to the list: timed in JS, a busy app takes it for a tap', async () => {
    const onMenu = vi.fn();
    const r = render(
      <ThemeProvider themeId="pop-night">
        <FolderCard id="car" name="Car" line="Empty" filled={false} {...folderFace({ name: 'Car' })} onPress={() => {}} onLongPress={onMenu} />
      </ThemeProvider>
    );
    vi.useFakeTimers();
    fireEvent.mouseDown(r.getByLabelText('Car, folder, Empty'), { button: 0 });
    await act(async () => void vi.advanceTimersByTime(1200));
    vi.useRealTimers();
    expect(onMenu).not.toHaveBeenCalled();
  });
});

describe('the folder sheet', () => {
  const open = (props: Partial<React.ComponentProps<typeof FolderLookSheet>> = {}) => {
    const onSave = vi.fn();
    const r = render(
      <ThemeProvider themeId="pop-night">
        <FolderLookSheet open onOpenChange={() => {}} folder={null} looks onSave={onSave} {...props} />
      </ThemeProvider>
    );
    return { r, onSave };
  };
  const press = (el: HTMLElement) => act(async () => void fireEvent.click(el));

  it('offers every picture and every colour, and saves the ones tapped', async () => {
    const { r, onSave } = open({ folder: { name: 'Car', icon: null, color: null } });
    for (const icon of FOLDER_ICONS) expect(r.getByLabelText(FOLDER_ICON_LABELS[icon])).toBeTruthy();
    for (const colour of FOLDER_COLOURS) expect(r.getByLabelText(FOLDER_TONES[colour].label)).toBeTruthy();
    await press(r.getByLabelText(FOLDER_ICON_LABELS.gift));
    await press(r.getByLabelText(FOLDER_TONES.mint.label));
    await press(r.getByText('Save'));
    expect(onSave).toHaveBeenCalledWith({ icon: 'gift', colour: 'mint' });
  });

  it('asks for the name alone on a server that keeps no looks', () => {
    const { r } = open({ looks: false });
    expect(r.getByLabelText('Folder name')).toBeTruthy();
    expect(r.queryByText('Automatic')).toBeNull();
    expect(r.queryByLabelText(FOLDER_ICON_LABELS.gift)).toBeNull();
  });
});
