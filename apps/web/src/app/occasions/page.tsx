'use client';

// Occasions: birthdays, anniversaries and other days, the gift ideas for
// them, and everyone's wishlists. The lede is the next day coming up (H1);
// under it, the ideas for the occasion in focus, then every occasion, then
// the wishlists. A gift kept from someone never reaches their device (the
// database drops it), so on their own day a member sees only their wishlist.
// What the page shows and does is core useOccasionsPage.
// Native twin: apps/mobile/src/app/(tabs)/occasions/index.tsx.
import { Fragment } from 'react';
import { ChevronDown, Gift, LayoutDashboard, Plus } from "@/components/ui/icons";
import { MICRO_LABEL_CLASS, useOccasionsPage, type FoldedRows, type GiftIdeaRow, type OccasionFocus, type OtherWishRow } from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { PageHead } from '@/components/ui/page-head';
import { ListGroup, ListItem, ListItemContent, ListItemMeta, ListItemTitle, ListItemTitleText } from '@/components/ui/list-item';
import { LeadingTile } from '@/components/ui/leading-tile';
import { EmptyState } from '@/components/ui/empty-state';
import { OfflineNote } from '@/components/ui/offline-note';
import { useWideLayout } from '@/lib/desktop-layout';
import { useRowContextMenu } from '@/components/ui/row-context-menu';
import { cn } from '@/lib/utils';
import { IdeaCard } from './idea-card';
import { IdeaFormSheet } from './idea-form-sheet';
import { OccasionFormSheet } from './occasion-form-sheet';
import { WishFormSheet } from './wish-form-sheet';
import { FirstSteps } from '@/components/first-steps';
import { PanelsSheet } from '@/components/panels-sheet';
import { OccasionsKpiStrip, OccasionsRibbon, PeopleCards } from './occasions-desk';
import { AddButton } from '@/components/ui/add-button';
import { FocusFlash } from '@/components/focus-flash';
import { SkeletonPage } from "@/components/ui/skeleton";

export default function OccasionsPage() {
  const { group, groupMembers, memberProfiles, currentUserId, loading, userSettings } = useDataCache();
  const wide = useWideLayout();
  const page = useOccasionsPage({
    group,
    currentUserId,
    memberProfiles,
    userSettings,
    loading,
    exitMs: 0,
    openUrl: (url) => window.open(url, '_blank', 'noopener,noreferrer'),
    showList: () => document.getElementById('occasions-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
  });
  const { lede, focus, occasions, mine, occasionSheet, ideaCard, ideaSheet, wishSheet } = page;

  if (!page.ready) return <SkeletonPage />;
  if (!group || !currentUserId) return <div className="p-6 text-muted-foreground">No group selected</div>;

  return (
    <div className={cn('mx-auto space-y-4 p-4 md:p-6 pb-24', wide ? 'max-w-[1400px] lg:px-8' : 'max-w-3xl')}>
      <FocusFlash onFocus={page.openOccasion} />
      <PageHead
        layout="inline"
        value={lede.value}
        label={lede.label}
        caption={lede.caption}
        actions={
          <>
            <OfflineNote />
            {!page.empty && (
              <button
                type="button"
                onClick={page.choosePanels}
                aria-label="Choose panels"
                className="inline-flex size-11 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <LayoutDashboard className="h-5 w-5" />
              </button>
            )}
            <AddButton onClick={page.addOccasion} ariaLabel="Add an occasion" />
          </>
        }
      />

      {page.empty ? (
        <EmptyState
          icon={Gift}
          title="No occasions yet"
          description="Add birthdays and other days to plan gifts for. A gift idea can be kept from the person it's for, so the surprise holds."
        >
          <FirstSteps moduleId="occasions" add={{ label: 'Add an occasion', onClick: page.addOccasion }} />
        </EmptyState>
      ) : (
        <div className="space-y-5">
          {page.panels.map((panel) =>
              panel.id === 'kpis' ? (
                <OccasionsKpiStrip key="kpis" kpis={page.kpis} nameOf={page.nameOf} />
              ) : panel.id === 'year' ? (
                <OccasionsRibbon
                  key="year"
                  marks={page.ribbon.marks}
                  months={page.ribbon.months}
                  labelOf={(m) => page.nameOf(m.occasion)}
                  onOpen={(m) => page.openOccasion(m.occasion.id)}
                />
              ) : panel.id === 'people' ? (
                <PeopleCards key="people" people={page.people} onOpen={(p) => page.openOccasion(p.occasion.id)} />
              ) : (
                <div key="list" id="occasions-list" className="scroll-mt-4">
                  <div className={cn(wide ? 'grid grid-cols-2 items-start gap-6' : 'space-y-5')}>
                    <div className="space-y-5">
                      {focus && <FocusBlock focus={focus} />}

                      {occasions.rows.length > 0 && (
                        <div className="space-y-1.5">
                          <p className={MICRO_LABEL_CLASS}>Occasions</p>
                          <ListGroup cap={false}>
                            {occasions.rows.map((o) => (
                              <ListItem key={o.id} asChild className={cn('cursor-pointer hover:bg-muted/50', o.current && 'bg-muted/40')}>
                                <button type="button" onClick={o.pick} className="text-left" data-focus-id={o.id} aria-current={o.current ? 'true' : undefined}>
                                  <LeadingTile sectionId="occasions" Icon={Gift} size="md" />
                                  <ListItemContent>
                                    <ListItemTitle>
                                      <ListItemTitleText>{o.title}</ListItemTitleText>
                                    </ListItemTitle>
                                    <ListItemMeta>
                                      <span className="truncate">{o.subtitle}</span>
                                    </ListItemMeta>
                                  </ListItemContent>
                                  <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{o.when}</span>
                                </button>
                              </ListItem>
                            ))}
                            <ShowAllRow fold={occasions.fold} />
                          </ListGroup>
                        </div>
                      )}
                    </div>

                    <div className="space-y-5">
                      <div className="space-y-1.5">
                        <div className="flex items-baseline justify-between gap-2">
                          <p className={MICRO_LABEL_CLASS}>My wishlist</p>
                          <span className="px-1 text-[11px] text-muted-foreground">Everyone can see this</span>
                        </div>
                        <ListGroup cap={false}>
                          {mine.rows.map((w) => (
                            <ListItem key={w.id} asChild className="cursor-pointer hover:bg-muted/50">
                              <button type="button" onClick={w.open} className="text-left">
                                <ListItemContent>
                                  <ListItemTitle>
                                    <ListItemTitleText>{w.title}</ListItemTitleText>
                                  </ListItemTitle>
                                  {w.notes && (
                                    <ListItemMeta>
                                      <span className="truncate">{w.notes}</span>
                                    </ListItemMeta>
                                  )}
                                </ListItemContent>
                                {w.price && <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{w.price}</span>}
                              </button>
                            </ListItem>
                          ))}
                          <ShowAllRow fold={mine.fold} />
                          <ListItem asChild className="cursor-pointer hover:bg-muted/50">
                            <button type="button" onClick={mine.add} className="text-left text-primary">
                              <Plus className="size-[18px] shrink-0" />
                              <ListItemContent className="self-center">
                                <ListItemTitle>{mine.addLabel}</ListItemTitle>
                              </ListItemContent>
                            </button>
                          </ListItem>
                        </ListGroup>
                      </div>

                      {page.others.map((o) => (
                        <OtherWishlist key={o.userId} {...o} />
                      ))}
                    </div>
                  </div>
                </div>
              ),
            )}
        </div>
      )}

      <PanelsSheet {...page.panelsSheet} />

      {occasionSheet.shown && (
        <OccasionFormSheet
          key={occasionSheet.key}
          isOpen
          onClose={occasionSheet.close}
          occasion={occasionSheet.occasion}
          api={page.api}
          groupId={group.id}
          currentUserId={currentUserId}
          members={groupMembers}
          profiles={memberProfiles}
          onSaved={occasionSheet.onSaved}
          calendar={occasionSheet.calendar}
        />
      )}

      {ideaCard.shown && (
        <IdeaCard
          key={ideaCard.key}
          ideaId={ideaCard.shown.id}
          onClose={ideaCard.close}
          onEditAll={ideaCard.editAll}
          api={page.api}
          currentUserId={currentUserId}
          members={groupMembers}
          profiles={memberProfiles}
          features={page.features}
        />
      )}

      {ideaSheet.shown && (
        <IdeaFormSheet
          key={ideaSheet.key}
          isOpen
          onClose={ideaSheet.close}
          idea={ideaSheet.idea}
          occasion={ideaSheet.occasion}
          api={page.api}
          groupId={group.id}
          currentUserId={currentUserId}
          members={groupMembers}
          profiles={memberProfiles}
          features={page.features}
        />
      )}

      {wishSheet.shown && (
        <WishFormSheet key={wishSheet.key} isOpen onClose={wishSheet.close} item={wishSheet.item} api={page.api} groupId={group.id} currentUserId={currentUserId} />
      )}
    </div>
  );
}

/** The occasion in focus: its ideas and budget, or on your own day only a note. */
function FocusBlock({ focus }: { focus: OccasionFocus }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <p className={MICRO_LABEL_CLASS}>{focus.heading}</p>
        <button type="button" onClick={focus.edit} className="min-h-9 px-1 text-[12.5px] font-medium text-primary hover:underline">
          Edit
        </button>
      </div>
      {focus.own ? (
        <div className="space-y-1 rounded-xl bg-muted/30 px-4 py-6 text-center">
          <Gift className="mx-auto size-5 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">Nothing to see here. Your wishlist is where you can drop hints.</p>
        </div>
      ) : (
        <ListGroup cap={false}>
          <ListItem>
            <ListItemContent>
              <ListItemTitle>
                <ListItemTitleText>{focus.title}</ListItemTitleText>
              </ListItemTitle>
              <ListItemMeta>
                <span className="truncate">{focus.line}</span>
              </ListItemMeta>
            </ListItemContent>
            {focus.budget && <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{focus.budget}</span>}
          </ListItem>
          {focus.ideas.rows.map((idea) => (
            <IdeaRow key={idea.id} idea={idea} />
          ))}
          <ShowAllRow fold={focus.ideas.fold} />
          <ListItem asChild className="cursor-pointer hover:bg-muted/50">
            <button type="button" onClick={focus.addIdea} className="text-left text-primary">
              <Plus className="size-[18px] shrink-0" />
              <ListItemContent className="self-center">
                <ListItemTitle>Add a gift idea</ListItemTitle>
              </ListItemContent>
            </button>
          </ListItem>
          {focus.past.map((year) => (
            <Fragment key={year.key}>
              <ListItem asChild className="cursor-pointer hover:bg-muted/50">
                <button type="button" onClick={year.toggle} aria-expanded={year.open} className="text-left">
                  <ListItemContent>
                    <ListItemTitle>
                      <ListItemTitleText>{year.label}</ListItemTitleText>
                    </ListItemTitle>
                    <ListItemMeta>
                      <span className="truncate">{year.line}</span>
                    </ListItemMeta>
                  </ListItemContent>
                  {year.spent && <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{year.spent}</span>}
                  <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground transition-transform', year.open && 'rotate-180')} />
                </button>
              </ListItem>
              {year.ideas.map((idea) => (
                <IdeaRow key={idea.id} idea={idea} />
              ))}
            </Fragment>
          ))}
        </ListGroup>
      )}
    </div>
  );
}

/**
 * A gift idea row: a tap opens its card; right-click (or a long press on a
 * touch screen) brings the row menu with Edit (Hearth §13.7).
 */
function IdeaRow({ idea }: { idea: GiftIdeaRow }) {
  const rowMenu = useRowContextMenu(idea.menu);
  // The menu renders beside the row: clicks inside it must not reach the row's button.
  return (
    <>
      <ListItem asChild className="cursor-pointer hover:bg-muted/50">
        <button
          type="button"
          onClick={idea.open}
          onContextMenu={(e) => {
            if (rowMenu.onContextMenu(e)) return;
            // Touch: a long press opens the full edit form.
            e.preventDefault();
            idea.edit();
          }}
          className="text-left"
        >
          <ListItemContent>
            <ListItemTitle>
              <ListItemTitleText>{idea.title}</ListItemTitleText>
            </ListItemTitle>
            <ListItemMeta>
              <span className="truncate">{idea.meta}</span>
            </ListItemMeta>
          </ListItemContent>
        </button>
      </ListItem>
      {rowMenu.menu}
    </>
  );
}

/** The fold under a long list: "Show 3 more", then "Show less". */
function ShowAllRow({ fold }: { fold: FoldedRows<unknown>['fold'] }) {
  if (!fold) return null;
  return (
    <ListItem asChild className="cursor-pointer hover:bg-muted/50">
      <button type="button" onClick={fold.toggle} aria-expanded={fold.open} className="text-left text-primary">
        <ChevronDown className={cn('size-[18px] shrink-0 transition-transform', fold.open && 'rotate-180')} />
        <ListItemContent className="self-center">
          <ListItemTitle>{fold.label}</ListItemTitle>
        </ListItemContent>
      </button>
    </ListItem>
  );
}

/** Another member's wishlist, with "I'll get this" on each wish nobody has taken. */
function OtherWishlist({ name, rows, fold }: { name: string } & FoldedRows<OtherWishRow>) {
  return (
    <div className="space-y-1.5">
      <p className={MICRO_LABEL_CLASS}>{name}&apos;s wishlist</p>
      <ListGroup>
        {rows.map((w) => (
          <ListItem key={w.id}>
            <ListItemContent>
              <ListItemTitle>
                {w.link ? (
                  <a href={w.link.url} target="_blank" rel="noreferrer" className="min-w-0 hover:underline">
                    <ListItemTitleText>{w.title}</ListItemTitleText>
                  </a>
                ) : (
                  <ListItemTitleText>{w.title}</ListItemTitleText>
                )}
              </ListItemTitle>
              {w.meta && (
                <ListItemMeta>
                  <span className="truncate">{w.meta}</span>
                </ListItemMeta>
              )}
            </ListItemContent>
            {w.taken ? (
              <span className="shrink-0 text-xs text-muted-foreground">{w.taken}</span>
            ) : (
              <button
                type="button"
                onClick={w.take}
                className="min-h-9 shrink-0 rounded-full bg-muted px-3 text-[12.5px] font-medium text-foreground hover:bg-muted/70"
              >
                I&apos;ll get this
              </button>
            )}
          </ListItem>
        ))}
        <ShowAllRow fold={fold} />
      </ListGroup>
      <p className="px-1 text-[11px] text-muted-foreground">{name} won&apos;t see who is getting what.</p>
    </div>
  );
}
