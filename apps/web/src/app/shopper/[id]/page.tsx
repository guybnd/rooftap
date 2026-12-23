'use client';

// HOUP-434: one Shopper item. The Hero is the cheapest price found (H1), the
// verdict line under it says how good a deal that is, the history card owns
// its range picker (H5), and "Where to buy" lists every store's price,
// nearest stock first at the same price. Plan to buy is the one primary
// action: a to-do (shopper.tasks) and a planned cost (shopper.costs), each
// only while its module is on. Native twin:
// apps/mobile/src/app/shopper/[id].tsx.
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { OfflineNote } from '@/components/ui/offline-note';
import { LoadingPage } from "@/components/ui/page-loading";
import { ArrowLeft, ExternalLink, Pencil, RefreshCw, X } from "@/components/ui/icons";
import { PRICE_RANGES, timeAgo, useManualPriceForm, useShopperItem, type ManualPriceFormProps, type ShopperOfferRow } from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { shopperApi } from '@/lib/shopper-api';
import { navLinkClickHandler } from '@/lib/view-transitions';
import { HeroLede } from '@/components/ui/hero-lede';
import { ListGroup, ListItem, ListItemContent, ListItemMeta, ListItemTitle, ListItemTitleText, ListItemTrailing } from '@/components/ui/list-item';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { PriceChart } from '../price-chart';
import { WantFormSheet } from '../want-form-sheet';

export default function ShopperItemPage() {
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const { group, currentUserId, isOnline } = useDataCache();
  const page = useShopperItem({ id, groupId: group?.id, currentUserId, isOnline, api: shopperApi, leave: () => router.push('/shopper'), exitMs: 0 });
  const { want, currency, check, history, priceForm, editSheet } = page;

  if (!group || !page.ready) return <LoadingPage />;
  if (!want) {
    return (
      <div className="p-6 text-muted-foreground">
        Item not found.{' '}
        <Link href="/shopper" className="text-primary hover:text-primary/80">
          Back to Shopper
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4 md:p-6 pb-24">
      <div className="flex items-center gap-2">
        <Link
          href="/shopper"
          aria-label="Back to Shopper"
          className="-ml-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
          onClick={navLinkClickHandler('back', router, '/shopper')}
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <p className="min-w-0 flex-1 truncate text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">{want.title}</p>
        <button
          type="button"
          onClick={check.run}
          disabled={check.busy || !check.canRun}
          aria-label="Check prices now"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
        >
          <RefreshCw className={cn('h-5 w-5', check.busy && 'animate-spin motion-reduce:animate-none')} />
        </button>
        <button
          type="button"
          onClick={page.edit}
          aria-label="Edit item"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <Pencil className="h-5 w-5" />
        </button>
      </div>
      <OfflineNote about="prices" />

      <div className="space-y-1.5">
        <HeroLede {...page.hero} />
        {page.verdictLine && <p className={cn('text-sm font-semibold', page.verdictLine.className)}>{page.verdictLine.text}</p>}
      </div>

      {/* History: one card, its range picker in the header (H5). */}
      <section className="space-y-3 rounded-3xl border border-border/60 bg-card p-4 shadow-[var(--card-shadow)]">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Price history</h2>
          <SegmentedControl ariaLabel="Range" size="sm" value={history.range} onChange={history.setRange} options={PRICE_RANGES} className="w-auto" />
        </div>
        <PriceChart {...history.chart} />
      </section>

      <section className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Where to buy</h2>
          <button
            type="button"
            onClick={priceForm.toggle}
            className="min-h-11 text-sm font-medium text-primary hover:text-primary/80"
          >
            {priceForm.open ? 'Cancel' : 'Add a price'}
          </button>
        </div>
        {priceForm.open && <OfflineNote about="control" />}
        {priceForm.open && <ManualPriceForm {...priceForm.form} />}
        {page.offers.length === 0 ? (
          <p className="px-1 py-4 text-sm text-muted-foreground">{page.nothingFound}</p>
        ) : (
          <ListGroup>
            {page.offers.map((row) => (
              <OfferRow key={row.offer.id} {...row} />
            ))}
          </ListGroup>
        )}
        {page.sourcesLine && <p className="px-1 text-xs text-muted-foreground">{page.sourcesLine}</p>}
      </section>

      {page.deals.length > 0 && (
        <section className="space-y-2">
          <h2 className="px-1 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Deals people shared</h2>
          <ListGroup>
            {page.deals.map((d) => (
              <ListItem asChild key={d.url}>
                <a href={d.url} target="_blank" rel="noopener noreferrer">
                  <ListItemContent>
                    <ListItemTitle>
                      <span className="line-clamp-2 whitespace-normal">{d.title}</span>
                    </ListItemTitle>
                    <ListItemMeta>
                      {d.source}
                      {d.posted_at && <span aria-hidden>·</span>}
                      {d.posted_at && <span>{timeAgo(d.posted_at)}</span>}
                    </ListItemMeta>
                  </ListItemContent>
                  <ListItemTrailing>
                    <ExternalLink className="h-4 w-4" />
                  </ListItemTrailing>
                </a>
              </ListItem>
            ))}
          </ListGroup>
        </section>
      )}

      {page.buttons && (
        <div className="grid grid-cols-2 gap-2 pt-2">
          <button
            type="button"
            onClick={page.buttons.second.run}
            className="inline-flex h-12 items-center justify-center rounded-2xl bg-muted px-4 text-sm font-semibold text-foreground hover:bg-accent"
          >
            {page.buttons.second.label}
          </button>
          <button
            type="button"
            onClick={page.buttons.main.run}
            className="inline-flex h-12 items-center justify-center rounded-2xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/80"
          >
            {page.buttons.main.label}
          </button>
        </div>
      )}

      {editSheet.value && (
        <WantFormSheet isOpen want={want} groupId={group.id} currency={currency} onClose={() => editSheet.hide()} onSave={page.save} onDelete={page.remove} />
      )}
    </div>
  );
}

function OfferRow({ offer, meta, price, onRemove }: ShopperOfferRow) {
  const body = (
    <>
      <ListItemContent>
        <ListItemTitle>
          <ListItemTitleText>{offer.store}</ListItemTitleText>
        </ListItemTitle>
        {meta && (
          <ListItemMeta>
            <span className={cn('tabular-nums', offer.in_stock === false && 'text-warning')}>{meta}</span>
          </ListItemMeta>
        )}
      </ListItemContent>
      <ListItemTrailing>
        <span className="text-sm font-semibold tabular-nums text-foreground">{price}</span>
        {onRemove && (
          <button
            type="button"
            aria-label={`Remove the price from ${offer.store}`}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onRemove();
            }}
            className="-mr-2 inline-flex h-11 w-11 items-center justify-center rounded-lg hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </ListItemTrailing>
    </>
  );
  if (!offer.url) return <ListItem>{body}</ListItem>;
  return (
    <ListItem asChild>
      <a href={offer.url} target="_blank" rel="noopener noreferrer">
        {body}
      </a>
    </ListItem>
  );
}

function ManualPriceForm({ currency, disabled, onSubmit }: ManualPriceFormProps) {
  const form = useManualPriceForm({ disabled, onSubmit });
  return (
    <form
      className="grid gap-2 rounded-3xl border border-border/60 bg-card p-4 sm:grid-cols-[1fr_8rem]"
      onSubmit={(e) => {
        e.preventDefault();
        void form.submit();
      }}
    >
      <Input aria-label="Store" placeholder="Store" value={form.store} onChange={(e) => form.setStore(e.target.value)} autoFocus className="h-11" />
      <Input
        aria-label={`Price in ${currency}`}
        placeholder="Price"
        inputMode="decimal"
        value={form.price}
        onChange={(e) => form.setPrice(e.target.value)}
        className="h-11"
      />
      <Input aria-label="Link (optional)" placeholder="Link (optional)" value={form.url} onChange={(e) => form.setUrl(e.target.value)} className="h-11 sm:col-span-2" />
      <button
        type="submit"
        disabled={!form.canSave}
        className="h-11 rounded-xl bg-muted text-sm font-semibold text-foreground hover:bg-accent disabled:opacity-50 sm:col-span-2"
      >
        Save price
      </button>
    </form>
  );
}
