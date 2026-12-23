// HOUP-1103, Guy's pick: each connected app shows its level; tapping it opens
// the three levels and Disconnect.
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { clearServerReadsForTests } from '@homeup/core';
import { ThemeProvider } from '@homeup/ui';

const calls: { method: string; path: string; body?: unknown }[] = [];
let apps: Record<string, unknown>[] = [];
vi.mock('@/lib/api-client', () => ({
  serverSession: async () => ({ origin: 'https://home.example', token: 't' }),
  api: {
    fetch: async (path: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      calls.push({ method, path, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (method === 'PATCH') apps = apps.map((a) => ({ ...a, ...JSON.parse(String(init!.body)) }));
      if (method === 'DELETE') apps = [];
      return Response.json(method === 'GET' ? { connections: apps } : { ok: true });
    },
  },
}));
vi.mock('@/lib/data-cache', () => ({ useDataCache: () => ({ userSettings: null, refresh: async () => {} }) }));

const { McpSettings } = await import('@/features/settings/panels/mcp-settings');

afterEach(() => {
  cleanup();
  clearServerReadsForTests();
  calls.length = 0;
});

describe('connected apps on the phone', () => {
  it('opens an app, changes its level, and disconnects it', async () => {
    apps = [{ id: 'c1', clientName: 'Duet', createdAt: new Date().toISOString(), lastUsedAt: null, access: 'files' }];
    render(
      <ThemeProvider themeId="pop-day">
        <McpSettings />
      </ThemeProvider>
    );
    await screen.findByText('Read and add files · never used');
    expect(screen.queryByText('Disconnect')).toBeNull();
    fireEvent.click(screen.getByText('Duet'));
    await screen.findByText('Disconnect');
    fireEvent.click(screen.getByText('Read only'));
    await screen.findByText('Read only · never used');
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ id: 'c1', access: 'read' });
    // Disconnect is off until the level is saved, so tap until it takes.
    await waitFor(() => {
      fireEvent.click(screen.getByText('Disconnect'));
      expect(calls.some((c) => c.method === 'DELETE' && c.path.endsWith('id=c1'))).toBe(true);
    });
    // The row goes from the list; the sheet still says Duet while it slides away.
    await waitFor(() => expect(screen.queryByText('Read only · never used')).toBeNull());
  });
});
