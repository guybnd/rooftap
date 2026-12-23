'use client';

// Occasions: birthdays, anniversaries and other days, the gift ideas for
// them, and everyone's wishlists. The lede is the next day coming up (H1);
// under it, the ideas for the occasion in focus, then every occasion, then
// the wishlists. A gift kept from someone never reaches their device (the
// database drops it), so on their own day a member sees only their wishlist.
// Native twin: apps/mobile/src/app/(tabs)/occasions/index.tsx.
import { Fragment, useCallback, useMemo, useState } from 'react';
import { ChevronDown, Gift, LayoutDashboard, Plus } from "@/components/ui/icons";
import {
  OCCASIONS_PANELS,
  OCCASIONS_PREVIEW,
  occasionPeople,
  occasionsKpis,
  occasionsRibbon,
  personName,
  useSavedScreenPanels,
  confirmRemoveIdea,
  formatMoney,
  giftIdeaRowMenu,
  ideaRowMeta,
  memberFirstName,
  occasionFocusView,
  occasionSubtitle,
  occasionTitle,
  pastGiftsLine,
  occasionWhenLabel,
  setIdeaStatus,
  takenBy,
  useListPreviews,
  useModules,
  useOccasions,
  useOccasionsScreen,
  wishMeta,
  wishTakenLabel,
  type GiftIdea,
  type Occasion,
  type OccasionsApi,
  type WishlistItem,
  pageReady,
  MICRO_LABEL_CLASS,
  type MemberProfiles,
} from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { useSettingsApp } from "@/lib/use-save-settings";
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

type Previews = ReturnType<typeof useListPreviews>;

export default function OccasionsPage() {
  const { group, groupMembers, memberProfiles, currentUserId, loading: cacheLoading, userSettings } = useDataCache();
  const modules = useModules();
  const { panels, sheet: panelsSheet, choose: choosePanels } = useSavedScreenPanels('occasions', OCCASIONS_PANELS, userSettings?.screen_panels, useSettingsApp());
  const features = { costs: modules.feature('occasions.costs'), shopper: modules.feature('occasions.shopper') };
  const api = useOccasions(group?.id, currentUserId, features);
  const wide = useWideLayout();
  const { today, focus, setFocusId, mine, othersLists, lede, empty } = useOccasionsScreen(api, currentUserId);

  const [editingOccasion, setEditingOccasion] = useState<{ id: string | null } | null>(null);
  const [editingIdea, setEditingIdea] = useState<{ id: string | null; occasionId: string | null } | null>(null);
  const [editingWish, setEditingWish] = useState<{ id: string | null } | null>(null);
  const [openIdea, setOpenIdea] = useState<string | null>(null);
  const closeIdea = useCallback(() => setOpenIdea(null), []);
  const previews = useListPreviews();
  const kpis = useMemo(
    () => occasionsKpis({ occasions: api.occasions, ideas: api.ideas, wishlist: api.wishlist, me: currentUserId, today }),
    [api.occasions, api.ideas, api.wishlist, currentUserId, today],
  );
  const ribbon = useMemo(() => occasionsRibbon(api.occasions, today), [api.occasions, today]);
  const people = useMemo(
    () => occasionPeople({ occasions: api.occasions, ideas: api.ideas, wishlist: api.wishlist, me: currentUserId, profiles: memberProfiles, today }),
    [api.occasions, api.ideas, api.wishlist, currentUserId, memberProfiles, today],
  );

  const openOccasion = (id: string) => {
    setFocusId(id);
    document.getElementById('occasions-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  if (cacheLoading || !pageReady(api.loaded, api.occasions)) return <SkeletonPage />;
  if (!group || !currentUserId) return <div className="p-6 text-muted-foreground">No group selected</div>;

  const editingOccasionRow = editingOccasion?.id ? api.occasionById.get(editingOccasion.id) : undefined;
  const editingIdeaRow = editingIdea?.id ? api.ideas.find((i) => i.id === editingIdea.id) : undefined;
  const editingWishRow = editingWish?.id ? api.wishlist.find((w) => w.id === editingWish.id) : undefined;
  const occasionRows = previews.rows('occasions', api.occasions, OCCASIONS_PREVIEW.occasions);
  const mineRows = previews.rows('mine', mine, OCCASIONS_PREVIEW.wishes);
  const ideaOccasion = editingIdea ? (editingIdea.occasionId ? api.occasionById.get(editingIdea.occasionId) ?? null : null) : null;

  return (
    <div className={cn('mx-auto space-y-4 p-4 md:p-6 pb-24', wide ? 'max-w-[1400px] lg:px-8' : 'max-w-3xl')}>
      <FocusFlash onFocus={openOccasion} />
      <PageHead
        layout="inline"
        value={lede.value}
        label={lede.label}
        caption={lede.caption}
        actions={
          <>
            <OfflineNote />
            {!empty && (
              <button
                type="button"
                onClick={choosePanels}
                aria-label="Choose panels"
                className="inline-flex size-11 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <LayoutDashboard className="h-5 w-5" />
              </button>
            )}
            <AddButton onClick={() => setEditingOccasion({ id: null })} ariaLabel="Add an occasion" />
          </>
        }
      />

      {empty ? (
        <EmptyState
          icon={Gift}
          title="No occasions yet"
          description="Add birthdays and other days to plan gifts for. A gift idea can be kept from the person it's for, so the surprise holds."
        >
          <FirstSteps moduleId="occasions" add={{ label: 'Add an occasion', onClick: () => setEditingOccasion({ id: null }) }} />
        </EmptyState>
      ) : (
        <div className="space-y-5">
          {panels.arranged
            .filter((p) => p.shown)
            .map((panel) =>
              panel.id === 'kpis' ? (
                <OccasionsKpiStrip key="kpis" kpis={kpis} nameOf={(o) => personName({ userId: o.person_id, name: o.person_name }, memberProfiles) ?? o.title} />
              ) : panel.id === 'year' ? (
                <OccasionsRibbon
                  key="year"
                  marks={ribbon.marks}
                  months={ribbon.months}
                  labelOf={(m) => personName({ userId: m.occasion.person_id, name: m.occasion.person_name }, memberProfiles) ?? m.occasion.title}
                  onOpen={(m) => openOccasion(m.occasion.id)}
                />
              ) : panel.id === 'people' ? (
                <PeopleCards key="people" people={people} onOpen={(p) => openOccasion(p.occasion.id)} />
              ) : (
                <div key="list" id="occasions-list" className="scroll-mt-4">
                  <div className={cn(wide ? 'grid grid-cols-2 items-start gap-6' : 'space-y-5')}>
                    <div className="space-y-5">
                      {focus && (
                        <FocusBlock
                          occasion={focus}
                          api={api}
                          me={currentUserId}
                          profiles={memberProfiles}
                          onEditOccasion={() => setEditingOccasion({ id: focus.id })}
                          onAddIdea={() => setEditingIdea({ id: null, occasionId: focus.id })}
                          onOpenIdea={(idea) => setOpenIdea(idea.id)}
                          onEditIdea={(idea) => setEditingIdea({ id: idea.id, occasionId: idea.occasion_id })}
                          previews={previews}
                        />
                      )}

                      {api.occasions.length > 0 && (
                        <div className="space-y-1.5">
                          <p className={MICRO_LABEL_CLASS}>Occasions</p>
                          <ListGroup cap={false}>
                            {occasionRows.shown.map((o) => (
                              <ListItem key={o.id} asChild className={cn('cursor-pointer hover:bg-muted/50', focus?.id === o.id && 'bg-muted/40')}>
                                <button type="button" onClick={() => setFocusId(o.id)} className="text-left" data-focus-id={o.id} aria-current={focus?.id === o.id ? 'true' : undefined}>
                                  <LeadingTile sectionId="occasions" Icon={Gift} size="md" />
                                  <ListItemContent>
                                    <ListItemTitle>
                                      <ListItemTitleText>{occasionTitle(o, currentUserId)}</ListItemTitleText>
                                    </ListItemTitle>
                                    <ListItemMeta>
                                      <span className="truncate">{occasionSubtitle(o, api.ideas, currentUserId, memberProfiles, today)}</span>
                                    </ListItemMeta>
                                  </ListItemContent>
                                  <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{occasionWhenLabel(o, today)}</span>
                                </button>
                              </ListItem>
                            ))}
                            <ShowAllRow rows={occasionRows} onToggle={() => previews.toggle('occasions')} />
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
                          {mineRows.shown.map((w) => (
                            <ListItem key={w.id} asChild className="cursor-pointer hover:bg-muted/50">
                              <button type="button" onClick={() => setEditingWish({ id: w.id })} className="text-left">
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
                                {w.price_cents ? <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{formatMoney(w.price_cents)}</span> : null}
                              </button>
                            </ListItem>
                          ))}
                          <ShowAllRow rows={mineRows} onToggle={() => previews.toggle('mine')} />
                          <ListItem asChild className="cursor-pointer hover:bg-muted/50">
                            <button type="button" onClick={() => setEditingWish({ id: null })} className="text-left text-primary">
                              <Plus className="size-[18px] shrink-0" />
                              <ListItemContent className="self-center">
                                <ListItemTitle>{mine.length ? 'Add to your wishlist' : 'Start your wishlist'}</ListItemTitle>
                              </ListItemContent>
                            </button>
                          </ListItem>
                        </ListGroup>
                      </div>

                      {othersLists.map(([userId, items]) => (
                        <OtherWishlist key={userId} userId={userId} items={items} api={api} me={currentUserId} profiles={memberProfiles} previews={previews} />
                      ))}
                    </div>
                  </div>
                </div>
              ),
            )}
        </div>
      )}

      <PanelsSheet {...panelsSheet} />

      {editingOccasion && (
        <OccasionFormSheet
          key={editingOccasion.id ?? 'new'}
          isOpen
          onClose={() => setEditingOccasion(null)}
          occasion={editingOccasionRow}
          api={api}
          groupId={group.id}
          currentUserId={currentUserId}
          members={groupMembers}
          profiles={memberProfiles}
          onSaved={(o) => setFocusId(o.id)}
          calendar={modules.feature('calendar.occasions') && modules.server('occasions.calendar')}
        />
      )}

      {openIdea && (
        <IdeaCard
          key={openIdea}
          ideaId={openIdea}
          onClose={closeIdea}
          onEditAll={(idea) => {
            setOpenIdea(null);
            setEditingIdea({ id: idea.id, occasionId: idea.occasion_id });
          }}
          api={api}
          currentUserId={currentUserId}
          members={groupMembers}
          profiles={memberProfiles}
          features={features}
        />
      )}

      {editingIdea && (
        <IdeaFormSheet
          key={editingIdea.id ?? 'new'}
          isOpen
          onClose={() => setEditingIdea(null)}
          idea={editingIdeaRow}
          occasion={ideaOccasion}
          api={api}
          groupId={group.id}
          currentUserId={currentUserId}
          members={groupMembers}
          profiles={memberProfiles}
          features={features}
        />
      )}

      {editingWish && (
        <WishFormSheet
          key={editingWish.id ?? 'new'}
          isOpen
          onClose={() => setEditingWish(null)}
          item={editingWishRow}
          api={api}
          groupId={group.id}
          currentUserId={currentUserId}
        />
      )}
    </div>
  );
}

/** The occasion in focus: its ideas and budget, or on your own day only a note. */
function FocusBlock({
  occasion,
  api,
  me,
  profiles,
  onEditOccasion,
  onAddIdea,
  onOpenIdea,
  onEditIdea,
  previews,
}: {
  occasion: Occasion;
  api: OccasionsApi;
  me: string;
  profiles: MemberProfiles;
  onEditOccasion: () => void;
  onAddIdea: () => void;
  onOpenIdea: (idea: GiftIdea) => void;
  onEditIdea: (idea: GiftIdea) => void;
  previews: Previews;
}) {
  const { own, ideas, allKept, heading, title, line, budget, past } = occasionFocusView(occasion, api.ideas, me, profiles, api.today);
  const ideaRows = previews.rows(`ideas:${occasion.id}`, ideas, OCCASIONS_PREVIEW.ideas);

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <p className={MICRO_LABEL_CLASS}>{heading}</p>
        <button type="button" onClick={onEditOccasion} className="min-h-9 px-1 text-[12.5px] font-medium text-primary hover:underline">
          Edit
        </button>
      </div>
      {own ? (
        <div className="space-y-1 rounded-xl bg-muted/30 px-4 py-6 text-center">
          <Gift className="mx-auto size-5 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">Nothing to see here. Your wishlist is where you can drop hints.</p>
        </div>
      ) : (
        <ListGroup cap={false}>
          <ListItem>
            <ListItemContent>
              <ListItemTitle>
                <ListItemTitleText>{title}</ListItemTitleText>
              </ListItemTitle>
              <ListItemMeta>
                <span className="truncate">{line}</span>
              </ListItemMeta>
            </ListItemContent>
            {budget && <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{budget}</span>}
          </ListItem>
          {ideaRows.shown.map((idea) => (
            <IdeaRow
              key={idea.id}
              idea={idea}
              meta={ideaRowMeta(idea, occasion, profiles, allKept)}
              api={api}
              onOpen={() => onOpenIdea(idea)}
              onEdit={() => onEditIdea(idea)}
            />
          ))}
          <ShowAllRow rows={ideaRows} onToggle={() => previews.toggle(`ideas:${occasion.id}`)} />
          <ListItem asChild className="cursor-pointer hover:bg-muted/50">
            <button type="button" onClick={onAddIdea} className="text-left text-primary">
              <Plus className="size-[18px] shrink-0" />
              <ListItemContent className="self-center">
                <ListItemTitle>Add a gift idea</ListItemTitle>
              </ListItemContent>
            </button>
          </ListItem>
          {past.map((year) => {
            const key = `past:${occasion.id}:${year.day}`;
            const open = previews.isOpen(key);
            return (
              <Fragment key={key}>
                <ListItem asChild className="cursor-pointer hover:bg-muted/50">
                  <button type="button" onClick={() => previews.toggle(key)} aria-expanded={open} className="text-left">
                    <ListItemContent>
                      <ListItemTitle>
                        <ListItemTitleText>{year.label}</ListItemTitleText>
                      </ListItemTitle>
                      <ListItemMeta>
                        <span className="truncate">{pastGiftsLine(year)}</span>
                      </ListItemMeta>
                    </ListItemContent>
                    {year.spentCents > 0 && <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{formatMoney(year.spentCents)}</span>}
                    <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
                  </button>
                </ListItem>
                {open &&
                  year.ideas.map((idea) => (
                    <IdeaRow key={idea.id} idea={idea} meta={ideaRowMeta(idea, occasion, profiles, allKept)} api={api} onOpen={() => onOpenIdea(idea)} onEdit={() => onEditIdea(idea)} />
                  ))}
              </Fragment>
            );
          })}
        </ListGroup>
      )}
    </div>
  );
}

/**
 * A gift idea row: a tap opens its card; right-click (or a long press on a
 * touch screen) brings the row menu with Edit (Hearth §13.7).
 */
function IdeaRow({
  idea,
  meta,
  api,
  onOpen,
  onEdit,
}: {
  idea: GiftIdea;
  meta: string;
  api: OccasionsApi;
  onOpen: () => void;
  onEdit: () => void;
}) {
  const rowMenu = useRowContextMenu(() =>
    giftIdeaRowMenu(idea, {
      onOpen,
      onOpenLink: (url) => window.open(url, '_blank', 'noopener,noreferrer'),
      onStatus: (status) => setIdeaStatus(api, idea, status),
      onEdit,
      onRemove: () => void confirmRemoveIdea(api, idea),
    }),
  );
  // The menu renders beside the row: clicks inside it must not reach the row's button.
  return (
    <>
      <ListItem asChild className="cursor-pointer hover:bg-muted/50">
        <button
          type="button"
          onClick={onOpen}
          onContextMenu={(e) => {
            if (rowMenu.onContextMenu(e)) return;
            // Touch: a long press opens the full edit form.
            e.preventDefault();
            onEdit();
          }}
          className="text-left"
        >
          <ListItemContent>
            <ListItemTitle>
              <ListItemTitleText>{idea.title}</ListItemTitleText>
            </ListItemTitle>
            <ListItemMeta>
              <span className="truncate">{meta}</span>
            </ListItemMeta>
          </ListItemContent>
        </button>
      </ListItem>
      {rowMenu.menu}
    </>
  );
}

/** The fold under a long list: "Show 3 more", then "Show less". */
function ShowAllRow({ rows, onToggle }: { rows: { more: number; open: boolean; foldable: boolean }; onToggle: () => void }) {
  if (!rows.foldable) return null;
  return (
    <ListItem asChild className="cursor-pointer hover:bg-muted/50">
      <button type="button" onClick={onToggle} aria-expanded={rows.open} className="text-left text-primary">
        <ChevronDown className={cn('size-[18px] shrink-0 transition-transform', rows.open && 'rotate-180')} />
        <ListItemContent className="self-center">
          <ListItemTitle>{rows.open ? 'Show less' : `Show ${rows.more} more`}</ListItemTitle>
        </ListItemContent>
      </button>
    </ListItem>
  );
}

/** Another member's wishlist, with "I'll get this" on each wish nobody has taken. */
function OtherWishlist({
  userId,
  items,
  api,
  me,
  profiles,
  previews,
}: {
  userId: string;
  items: WishlistItem[];
  api: OccasionsApi;
  me: string;
  profiles: MemberProfiles;
  previews: Previews;
}) {
  const name = memberFirstName(userId, profiles);
  const rows = previews.rows(`wishes:${userId}`, items, OCCASIONS_PREVIEW.wishes);
  return (
    <div className="space-y-1.5">
      <p className={MICRO_LABEL_CLASS}>{name}&apos;s wishlist</p>
      <ListGroup>
        {rows.shown.map((w) => {
          const taken = takenBy(w, api.ideas);
          const meta = wishMeta(w);
          return (
            <ListItem key={w.id}>
              <ListItemContent>
                <ListItemTitle>
                  {w.url ? (
                    <a href={w.url} target="_blank" rel="noreferrer" className="min-w-0 hover:underline">
                      <ListItemTitleText>{w.title}</ListItemTitleText>
                    </a>
                  ) : (
                    <ListItemTitleText>{w.title}</ListItemTitleText>
                  )}
                </ListItemTitle>
                {meta && (
                  <ListItemMeta>
                    <span className="truncate">{meta}</span>
                  </ListItemMeta>
                )}
              </ListItemContent>
              {taken ? (
                <span className="shrink-0 text-xs text-muted-foreground">
                  {wishTakenLabel(taken, me, profiles)}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => api.takeWish(w)}
                  className="min-h-9 shrink-0 rounded-full bg-muted px-3 text-[12.5px] font-medium text-foreground hover:bg-muted/70"
                >
                  I&apos;ll get this
                </button>
              )}
            </ListItem>
          );
        })}
        <ShowAllRow rows={rows} onToggle={() => previews.toggle(`wishes:${userId}`)} />
      </ListGroup>
      <p className="px-1 text-[11px] text-muted-foreground">{name} won&apos;t see who is getting what.</p>
    </div>
  );
}
