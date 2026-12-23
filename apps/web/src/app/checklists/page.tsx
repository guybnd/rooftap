'use client';

// FLUX-156: Checklists section — all-checklists list.
// Group-shared, offline-synced list of typed checklists (Plain / Repeating /
// Shopping) led by the section tile with the type's glyph, an optional relative
// date, live completion, and a "Start again" affordance on completed lists. New checklists are created from the
// New flow (/checklists/new). Distinct from the legacy /checklist apartment-scoring
// route (relabelled "Apartment Checklist" in the nav).

import { useRouter } from 'next/navigation';
import { ListChecks } from "@/components/ui/icons";
import { useDataCache } from '@/lib/data-cache';
import { useChecklistsPage } from '@homeup/core';
import { PageHead } from '@/components/ui/page-head';
import { ChecklistRow } from './checklist-row';
import { useWideLayout } from '@/lib/desktop-layout';
import { WideList } from '@/components/wide-list';
import { cn } from '@/lib/utils';
import { FirstSteps } from '@/components/first-steps';
import { EmptyState } from '@/components/ui/empty-state';
import { AddButton } from '@/components/ui/add-button';
import { SkeletonPage } from "@/components/ui/skeleton";

export default function ChecklistsPage() {
  const router = useRouter();
  const wide = useWideLayout();
  const { group, currentUserId, loading: cacheLoading } = useDataCache();
  const page = useChecklistsPage({ groupId: group?.id, currentUserId, openList: (id) => router.push(`/checklists/${id}`) });

  if (cacheLoading || !page.ready) return <SkeletonPage />;
  if (!group) return <div className="p-6 text-muted-foreground">No group selected</div>;

  return (
    <div className={cn('mx-auto space-y-4 p-4 md:p-6 pb-24', wide ? 'max-w-[1400px] lg:px-8' : 'max-w-3xl')}>
      {/* Hearth v2 (Pulse, H1): the active count is the page's Hero lede;
          New checklist sits beside it. Mirrors mobile's grammar. */}
      <PageHead
        {...page.hero}
        actions={
          <AddButton href="/checklists/new" ariaLabel="New checklist" />
        }
      />

      {page.empty ? (
        <EmptyState icon={ListChecks} title="No checklists yet" description="Lists you work through together: packing, hosting, moving in.">
          <FirstSteps moduleId="checklists" add={{ label: 'New checklist', onClick: () => router.push('/checklists/new') }} />
        </EmptyState>
      ) : (
        <>
          <WideList>
            {page.active.map((l) => (
              <ChecklistRow
                key={l.id}
                list={l}
                items={page.itemsOf(l.id)}
                onSetDone={(done) => page.setDone(l, done)}
                onDelete={() => page.remove(l)}
              />
            ))}
          </WideList>

          {page.completed.length > 0 && (
            <div className="pt-2">
              <h2 className="mb-2 px-1 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                Completed
              </h2>
              <WideList>
                {page.completed.map((l) => (
                  <ChecklistRow
                    key={l.id}
                    list={l}
                    items={page.itemsOf(l.id)}
                    onStartAgain={() => page.startAgain(l)}
                    onSetDone={(done) => page.setDone(l, done)}
                    onDelete={() => page.remove(l)}
                  />
                ))}
              </WideList>
            </div>
          )}
        </>
      )}
    </div>
  );
}
