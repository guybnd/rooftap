// The Calendar's Month view, opened from the Day/Week/Month switch, with an
// event and a to-do on today (HOUP-678). The dev-only NativeWind crash it hit
// on the phone is covered in src/lib/css-interop-patch.test.ts; this checks
// the grid and the picked day's agenda render.
import { describe, expect, it } from 'vitest';
import { act, fireEvent, screen } from '@testing-library/react';
import { renderScreen } from './render-screen';
import { ME } from './screen-state';
import { row } from './rows';

describe('calendar Month view', () => {
  it('opens from the span switch and shows the grid and the day', async () => {
    const { default: Screen } = await import('../app/(tabs)/calendar/index');
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const r = await renderScreen(Screen, {
      modules: ['household', 'calendar'],
      tables: {
        events: [
          row('events', { title: 'Dentist', category: 'medical', starts_at: `${today}T14:00:00`, ends_at: `${today}T15:00:00`, created_by: ME }),
        ],
        household_tasks: [row('household_tasks', { title: 'Mow the lawn', due_date: today, assigned_to: ME })],
      },
    });
    const errors: unknown[] = [];
    const onError = (e: ErrorEvent) => errors.push(e.error);
    window.addEventListener('error', onError);
    await act(async () => {
      fireEvent.click(screen.getByLabelText('Month'));
      await new Promise((res) => setTimeout(res, 0));
    });
    window.removeEventListener('error', onError);
    expect(errors).toEqual([]);
    const text = r.text();
    expect(text).toContain('SMTWTFS');
    expect(text).toContain('Dentist');
    expect(text).toContain('Mow the lawn');
    r.unmount();
  });
});
