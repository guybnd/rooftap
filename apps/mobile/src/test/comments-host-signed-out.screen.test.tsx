// HOUP-962: the comments sheet host mounts at the root layout, also on a fresh
// install before anyone signs in. No Supabase client is bound then, and the
// host read it with the throwing getter, so the first launch showed "This
// screen tripped" and never reached sign-in. Here the client module behaves
// as it does before sign-in: the throwing getter throws, the bound one is empty.
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';

const notBound = (): never => {
  throw new Error('Native Supabase client not yet bound');
};
vi.mock('@/lib/supabase-client', () => ({
  getSupabaseClient: notBound,
  getCurrentSupabaseClient: notBound,
  getBoundSupabaseClient: () => undefined,
  onSupabaseClientChange: () => () => {},
  hasStoredSession: async () => false,
  resetSupabaseClient: () => {},
  performFullReset: async () => {},
  signOut: async () => {},
}));

const { ThemeProvider } = await import('@homeup/ui');
const { CommentsSheetHost } = await import('@/components/comments/comments-sheet-host');

afterEach(() => cleanup());

describe('the comments sheet host before sign-in', () => {
  it('renders without a bound client instead of throwing', () => {
    expect(() =>
      render(
        <ThemeProvider themeId="pop-day">
          <CommentsSheetHost />
        </ThemeProvider>
      )
    ).not.toThrow();
  });
});
