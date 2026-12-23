"use client";

import { Search, ChevronDown, ExternalLink, Settings } from "@/components/ui/icons";
import Link from "next/link";
import { MenuLabel, PopMenu } from "@/app/setup/pop-menu";
import { suppressNextSheetTidy } from "@/hooks/use-sheet-gestures";
import { useDataCache } from "@/lib/data-cache";
import { savedSearches$, useReconnectSync } from "@homeup/core";
import type { SavedSearch } from '@homeup/core';
import { useRows } from '@homeup/core';

export function SavedSearchPicker() {
  const { group } = useDataCache();
  const searches$ = savedSearches$(group?.id);
  useReconnectSync(searches$);
  const savedSearches = useRows(searches$);

  if (savedSearches.length === 0) {
    return (
      <Link
        href="/settings"
        className="inline-flex h-10 items-center gap-2 rounded-xl border border-border/60 bg-card/70 px-3.5 text-sm font-medium text-foreground hover:bg-muted/60 transition-colors"
      >
        <Search className="h-4 w-4 text-muted-foreground" />
        <span>
          Find more<span className="hidden md:inline"> apartments</span>
        </span>
        <Settings className="h-3.5 w-3.5 text-muted-foreground/60" />
      </Link>
    );
  }

  return (
    <PopMenu
      mobileSheet
      width="w-[280px]"
      triggerClassName="group inline-flex h-10 items-center gap-2 rounded-xl border border-border/60 bg-card/70 px-3.5 text-sm font-medium text-foreground hover:bg-muted/60 aria-expanded:bg-muted/60 transition-colors"
      trigger={
        <>
          <Search className="h-4 w-4 text-muted-foreground" />
          <span>
            Find more<span className="hidden md:inline"> apartments</span>
          </span>
          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground transition-transform group-aria-expanded:rotate-180" />
        </>
      }
    >
      {(close) => (
        <>
          <MenuLabel>Saved searches</MenuLabel>
          {savedSearches.map((s) => (
            <a
              key={s.id}
              role="menuitem"
              href={s.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={close}
              className="flex w-full items-center justify-between px-3.5 py-2.5 transition-colors hover:bg-muted/60"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{s.name}</p>
                <p className="truncate text-[11px] text-muted-foreground">{hostOf(s.url)}</p>
              </div>
              <ExternalLink className="ml-2 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            </a>
          ))}
          <div className="mt-1 border-t border-border/40 pt-1">
            <Link
              role="menuitem"
              href="/settings"
              onClick={() => {
                suppressNextSheetTidy();
                close();
              }}
              className="flex items-center gap-2 px-3.5 py-2.5 text-sm text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
            >
              <Settings className="h-3.5 w-3.5" />
              Manage searches
            </Link>
          </div>
        </>
      )}
    </PopMenu>
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}
