// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

const state = vi.hoisted(() => ({ server: true, feature: true, unlink: vi.fn(async () => {}), link: vi.fn(async () => {}) }));
vi.mock('@homeup/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@homeup/core')>();
  return {
    ...actual,
    useModules: () => ({ feature: () => state.feature, server: () => state.server }),
    useEntityFiles: () => ({
      files: [{ id: 'd1', title: 'Migdal home policy 2027', filename: 'm.pdf' }],
      candidates: [{ id: 'd2', title: 'Renewal form', filename: 'r.pdf', doc_type: 'other' }],
      loading: false,
      busy: false,
      link: state.link,
      unlink: state.unlink,
      upload: vi.fn(),
    }),
  };
});
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }));

import { FilesRow } from './files-row';

beforeEach(() => {
  state.server = true;
  state.feature = true;
});

describe('FilesRow', () => {
  it('shows the count, and the files with Attach a file when opened', () => {
    render(<FilesRow standalone groupId="g1" entityType="household_task" entityId="t1" />);
    expect(screen.getByText('Files')).toBeTruthy();
    expect(screen.getByText('1')).toBeTruthy();
    fireEvent.click(screen.getByText('Files'));
    expect(screen.getByText('Migdal home policy 2027')).toBeTruthy();
    expect(screen.getByText('Attach a file')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Remove from this to-do'));
    expect(state.unlink).toHaveBeenCalled();
  });

  it('is hidden on an older server, with the feature off, or before the item is saved', () => {
    state.server = false;
    const { container, rerender } = render(<FilesRow groupId="g1" entityType="household_task" entityId="t1" />);
    expect(container.textContent).toBe('');
    state.server = true;
    state.feature = false;
    rerender(<FilesRow groupId="g1" entityType="insurance_policy" entityId="p1" />);
    expect(container.textContent).toBe('');
    state.feature = true;
    rerender(<FilesRow groupId="g1" entityType="insurance_policy" entityId={null} />);
    expect(container.textContent).toBe('');
  });
});
