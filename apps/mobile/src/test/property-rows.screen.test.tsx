// HOUP-934: an item sheet's list of details opened blue and turned white: the
// Files row's tile tinted the list while it loaded. A list of details stays
// white whatever tiles its rows wear. Runs the real rows on react-native-web.
import * as React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { Paperclip } from 'lucide-react-native';
import { LeadingTile, PropertyGroup, PropertyIcon, PropertyRow, PropertyRows, ThemeProvider } from '@homeup/ui';
import { CalendarDays } from 'lucide-react-native';

afterEach(cleanup);

function Rows({ filesLoading, files }: { filesLoading: boolean; files: number }) {
  return (
    <ThemeProvider themeId="pop-day">
      <PropertyRows>
        <PropertyGroup>
          <PropertyRow key="due" id="due" leading={<PropertyIcon Icon={CalendarDays} />} label="Due" value="Today" valueSet />
          <PropertyRow key="files" id="files" leading={<LeadingTile sectionId="documents" Icon={Paperclip} size="sm" />} label="Files" value={files ? `${files} files` : 'None'} valueSet={files > 0} pending={filesLoading} />
        </PropertyGroup>
      </PropertyRows>
    </ThemeProvider>
  );
}

const flush = () => act(async () => void (await new Promise((r) => setTimeout(r, 0))));

describe('an item sheet list of details', () => {
  it('stays white when every row in it wears one section tile', async () => {
    const r = render(<Rows filesLoading={false} files={2} />);
    await flush();
    // The set list is the box that holds Due; under Pop a one-tile list took that tile's colour.
    const due = [...r.container.querySelectorAll('div')].find((d) => d.textContent === 'Due');
    let box: HTMLElement | null = due ?? null;
    const fills: string[] = [];
    while (box && box !== r.container) {
      const bg = getComputedStyle(box).backgroundColor;
      if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') fills.push(bg);
      box = box.parentElement;
    }
    expect(fills.length).toBeGreaterThan(0);
    expect(fills).toContain('rgb(255, 255, 255)');
    expect(fills.some((f) => f === 'rgb(187, 207, 253)')).toBe(false);
  });
});
