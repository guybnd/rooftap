'use client';

// Signed links for recipe pictures (photos.ts), for a list of rows or one
// recipe. A list asks once for every row's picture instead of once per row.

import { useEffect, useMemo, useState } from 'react';
import { getStoreEnvironment } from '../../data/store-environment';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cachedRecipePhotoUrl, recipePhotoUrls, requestRecipePhotoUrl } from './photos';

/** Path -> signed link for these pictures; paths without a link yet are missing until it arrives. */
export function useRecipePhotoUrls(paths: readonly (string | null | undefined)[]): ReadonlyMap<string, string> {
  const wanted = useMemo(() => [...new Set(paths.filter((p): p is string => !!p))].sort(), [paths]);
  const key = wanted.join('|');
  const [urls, setUrls] = useState<ReadonlyMap<string, string>>(() => cachedMap(wanted));
  useEffect(() => {
    if (!wanted.length) return;
    let live = true;
    const cached = cachedMap(wanted);
    if (cached.size) setUrls(cached);
    if (cached.size === wanted.length) return;
    const supabase = client();
    if (!supabase) return;
    recipePhotoUrls(supabase, wanted)
      .then((next) => {
        if (live) setUrls(next);
      })
      .catch(() => {
        // No link: the row keeps its glyph.
      });
    return () => {
      live = false;
    };
    // `key` stands for `wanted`: the list is rebuilt each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return urls;
}

/** The signed link for one recipe's picture, or null while there is none. Rows mounting together share one request. */
export function useRecipePhotoUrl(path: string | null | undefined): string | null {
  const [url, setUrl] = useState<{ path: string; url: string } | null>(() => {
    const hit = cachedRecipePhotoUrl(path);
    return path && hit ? { path, url: hit } : null;
  });
  useEffect(() => {
    const supabase = client();
    if (!path || !supabase) return;
    let live = true;
    requestRecipePhotoUrl(supabase, path).then((next) => {
      if (live && next) setUrl({ path, url: next });
    });
    return () => {
      live = false;
    };
  }, [path]);
  return path && url?.path === path ? url.url : null;
}
/** The app's client, or null before the app configured one (a screen demo): no picture then, never a crash. */
function client(): SupabaseClient | null {
  try {
    return getStoreEnvironment().supabase;
  } catch {
    return null;
  }
}

function cachedMap(paths: readonly string[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const p of paths) {
    const url = cachedRecipePhotoUrl(p);
    if (url) out.set(p, url);
  }
  return out;
}
