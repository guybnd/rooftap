'use client';

// FLUX-156: Checklists — New checklist flow.
// Create from scratch (title + type + optional date) or from a group template
// (seeded starters + user-authored). Creating a dated checklist links a dashboard
// to-do. What it does lives in core useNewChecklist, shared with the phone.

import { Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { LoadingPage } from "@/components/ui/page-loading";
import { ArrowLeft, CalendarDays, ChevronRight, Plus } from "@/components/ui/icons";
import { useDataCache } from '@/lib/data-cache';
import { CHECKLIST_TYPES, typeMeta, useNewChecklist } from '@homeup/core';
import { LeadingTile } from '@/components/ui/leading-tile';
import { Switch } from '@/components/ui/switch';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { DatePicker } from '@/components/date-picker';
import { checklistTypeIcon } from '../checklist-ui';

// useSearchParams needs a Suspense boundary for the static build.
export default function NewChecklistPage() {
  return (
    <Suspense>
      <NewChecklist />
    </Suspense>
  );
}

function NewChecklist() {
  const router = useRouter();
  const { group, currentUserId, loading: cacheLoading } = useDataCache();
  const page = useNewChecklist({
    groupId: group?.id,
    currentUserId,
    // Home's week board "add to this day".
    linkDate: useSearchParams().get('date'),
    openList: (id) => router.push(`/checklists/${id}`),
  });
  const { templates } = page;

  if (cacheLoading || !page.ready) return <LoadingPage />;
  if (!group) return <div className="p-6 text-muted-foreground">No group selected</div>;

  return (
    <div className="mx-auto max-w-3xl space-y-5 p-4 md:p-6 pb-24">
      <div className="flex items-center gap-2">
        <Link
          href="/checklists"
          aria-label="Back to checklists"
          className="-ml-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <h1 className="text-2xl font-bold text-foreground">New checklist</h1>
      </div>

      {/* ── From scratch ── */}
      <section className="space-y-4 rounded-3xl border border-border/60 bg-card p-4 shadow-[var(--card-shadow)]">
        <h2 className="text-base font-semibold text-foreground">Start from scratch</h2>

        <div>
          <label htmlFor="checklist-title" className="mb-1 block text-xs font-medium text-muted-foreground">
            Title
          </label>
          <input
            id="checklist-title"
            value={page.title}
            onChange={(e) => page.setTitle(e.target.value)}
            placeholder="e.g. Weekend camping trip"
            className="h-11 w-full rounded-lg border border-border bg-muted px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
          />
        </div>

        {/* Type: one segmented control (Lucide glyphs, not emoji) with the
            picked type's description under it, instead of three cramped cards. */}
        <div className="space-y-1.5">
          <span className="block text-xs font-medium text-muted-foreground">Type</span>
          <SegmentedControl
            options={CHECKLIST_TYPES.map((t) => {
              const Icon = checklistTypeIcon(t);
              return { value: t, label: typeMeta(t).label, icon: <Icon className="h-3.5 w-3.5" /> };
            })}
            value={page.type}
            onChange={page.setType}
            ariaLabel="Checklist type"
          />
          <p className="text-xs text-muted-foreground">
            {page.typeHint}
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex min-h-11 items-center gap-3">
            <CalendarDays className="h-4 w-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <div className="text-sm text-foreground">Add a date</div>
              {page.showsOnHome && <div className="text-xs text-muted-foreground">Shows on Home</div>}
            </div>
            <Switch checked={page.dated} onChange={page.setDated} label="Add a date" />
          </div>
          {page.dated && (
            <div className="rounded-2xl bg-muted/40 py-2">
              <DatePicker value={page.date} onChange={page.setDate} emptyLabel="No date" />
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={page.create}
          disabled={!page.canCreate}
          className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
        >
          <Plus className="h-4 w-4" />
          Create checklist
        </button>
      </section>

      {/* ── From a template ── one list card, hairline rows (H4: no card in card). */}
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2 px-1">
          <h2 className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
            Start from a template
          </h2>
          <Link
            href="/checklists/templates"
            className="inline-flex min-h-11 items-center gap-0.5 text-xs font-medium text-primary hover:text-primary/80"
          >
            Manage templates
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        {templates.length === 0 ? (
          <p className="px-1 text-sm text-muted-foreground">No templates yet.</p>
        ) : (
          <div className="divide-y divide-border/60 overflow-hidden rounded-3xl border border-border/60 bg-card shadow-[var(--card-shadow)]">
            {templates.map(({ template: tpl, meta }) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => page.createFrom(tpl)}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/50"
                >
                  <LeadingTile sectionId="checklists" Icon={checklistTypeIcon(tpl.default_type)} size="md" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-foreground">{tpl.title}</span>
                    <span className="block text-xs tabular-nums text-muted-foreground">{meta}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                </button>
            ))}
          </div>
        )}
        <p className="px-1 text-xs text-muted-foreground">
          A template copies its items, type and cadence.{page.showsOnHome && ' Turn on a date above to show it on Home.'}
        </p>
      </section>
    </div>
  );
}
