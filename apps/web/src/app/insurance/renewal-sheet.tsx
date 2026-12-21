'use client';

// Insurance: "Check prices" before a renewal (shared screen in the mockups).
// The renewal price against today's, what to check from the policy's own
// fields, the region's places to compare, the quotes the household got, and
// Renew. Every suggestion carries the advice note: general information,
// never advice, and no affiliate links.
// Native twin: apps/mobile/src/features/insurance/renewal-sheet.tsx.
import { useState } from 'react';
import { Check, ExternalLink, Info, Phone, X } from "@/components/ui/icons";
import {
  compareSites,
  policyMoney,
  parseMoneyInput,
  renewalChangeLine,
  renewalChecks,
  renewButtonLabel,
  todayISO,
  INSURANCE_ADVICE_NOTE,
  type InsuranceApi,
  type InsurancePolicy,
  quotePricePlaceholder,
} from '@homeup/core';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ListGroup, ListItem, ListItemContent, ListItemMeta, ListItemTitle, ListItemTrailing } from '@/components/ui/list-item';
import { cn } from '@/lib/utils';

export function RenewalSheet({
  open,
  onOpenChange,
  policy,
  api,
  region,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  policy: InsurancePolicy;
  api: InsuranceApi;
  region?: string | null;
}) {
  const [price, setPrice] = useState('');
  const [quoteFrom, setQuoteFrom] = useState('');
  const [quotePrice, setQuotePrice] = useState('');
  const changeLine = renewalChangeLine(policy, api.home);
  const rising = (policy.renewal_premium_cents ?? 0) > (policy.premium_cents ?? Infinity);
  const checks = renewalChecks(policy, api.home);
  const sites = compareSites(policy.kind, policy.country ?? region ?? undefined);

  const savePrice = () => {
    const cents = parseMoneyInput(price);
    if (cents == null) return;
    api.patch(policy.id, { renewal_premium_cents: cents });
    setPrice('');
  };
  const addQuote = () => {
    const cents = parseMoneyInput(quotePrice);
    if (!quoteFrom.trim() || cents == null) return;
    api.logQuote(policy, { provider: quoteFrom.trim(), cents, on: todayISO() });
    setQuoteFrom('');
    setQuotePrice('');
  };

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      overlayClassName="bg-black/40"
      className={cn(
        'max-h-[88vh] overflow-y-auto rounded-t-2xl border-t border-border bg-popover/95 text-popover-foreground shadow-2xl shadow-black/50 backdrop-blur-xl',
        'pb-[max(1rem,env(safe-area-inset-bottom))]',
        'sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border',
      )}
      handleClassName="sm:hidden"
    >
      <div className="space-y-4 px-4 pt-1 sm:pt-4">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-sm text-muted-foreground">{policy.title} renewal{policy.provider ? ` with ${policy.provider}` : ''}</p>
            {policy.renewal_premium_cents != null ? (
              <>
                <p data-money="" className="font-heading text-hero-section tabular-nums">{policyMoney(policy, api.home, policy.renewal_premium_cents)}</p>
                {changeLine && <p className={cn('text-sm', rising ? 'text-warning' : 'text-muted-foreground')}>{changeLine}</p>}
              </>
            ) : (
              <form
                className="mt-2 flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  savePrice();
                }}
              >
                <Input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Renewal price, from the letter" aria-label="Renewal price" className="tabular-nums" />
                <Button type="submit" variant="secondary" className="h-9 shrink-0" disabled={parseMoneyInput(price) == null}>
                  Save
                </Button>
              </form>
            )}
          </div>
          <button type="button" onClick={() => onOpenChange(false)} aria-label="Close" className="hidden size-8 shrink-0 items-center justify-center rounded-full hover:bg-muted sm:inline-flex">
            <X className="size-4" />
          </button>
        </div>

        {checks.length > 0 && (
          <section className="space-y-2 rounded-2xl bg-card p-4">
            <h2 className="font-heading text-sm font-semibold">Before you renew</h2>
            <ul className="space-y-2">
              {checks.map((c) => (
                <li key={c} className="flex gap-2 text-sm text-muted-foreground">
                  <Check className="mt-0.5 size-4 shrink-0 text-success" />
                  <span>{c}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {(sites.length > 0 || policy.claims_phone) && (
          <section className="space-y-2">
            <h2 className="px-1 text-sm font-medium text-muted-foreground">Places to compare</h2>
            <ListGroup>
              {sites.map((s) => (
                <ListItem key={s.url} asChild>
                  <a href={s.url} target="_blank" rel="noopener noreferrer">
                    <ListItemContent>
                      <ListItemTitle>{s.name}</ListItemTitle>
                      <ListItemMeta>{s.about}</ListItemMeta>
                    </ListItemContent>
                    <ListItemTrailing>
                      <ExternalLink className="size-4 text-muted-foreground" />
                    </ListItemTrailing>
                  </a>
                </ListItem>
              ))}
              {policy.claims_phone && (
                <ListItem asChild>
                  <a href={`tel:${policy.claims_phone.replace(/\s+/g, '')}`}>
                    <ListItemContent>
                      <ListItemTitle>Call {policy.provider ?? 'your insurer'}</ListItemTitle>
                      <ListItemMeta>Ask them to match your best quote</ListItemMeta>
                    </ListItemContent>
                    <ListItemTrailing>
                      <Phone className="size-4 text-muted-foreground" />
                    </ListItemTrailing>
                  </a>
                </ListItem>
              )}
            </ListGroup>
          </section>
        )}

        <section className="space-y-2">
          <h2 className="px-1 text-sm font-medium text-muted-foreground">Quotes you got</h2>
          {policy.quotes.length > 0 && (
            <ListGroup>
              {policy.quotes.map((q, i) => (
                <ListItem key={`${q.provider}-${q.on}-${i}`}>
                  <ListItemContent>
                    <ListItemTitle>{q.provider}</ListItemTitle>
                    {q.note && <ListItemMeta>{q.note}</ListItemMeta>}
                  </ListItemContent>
                  <ListItemTrailing className="gap-2">
                    <span className="tabular-nums text-sm">{policyMoney(policy, api.home, q.cents)}</span>
                    <button type="button" aria-label={`Remove the ${q.provider} quote`} onClick={() => api.removeQuote(policy, i)} className="inline-flex size-8 items-center justify-center rounded-full hover:bg-muted">
                      <X className="size-4 text-muted-foreground" />
                    </button>
                  </ListItemTrailing>
                </ListItem>
              ))}
            </ListGroup>
          )}
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              addQuote();
            }}
          >
            <Input value={quoteFrom} onChange={(e) => setQuoteFrom(e.target.value)} placeholder="Insurer" aria-label="Quote from" maxLength={120} />
            <Input inputMode="decimal" value={quotePrice} onChange={(e) => setQuotePrice(e.target.value)} placeholder={quotePricePlaceholder(policy)} aria-label="Quote price" className="w-36 shrink-0 tabular-nums" />
            <Button type="submit" variant="secondary" className="h-9 shrink-0" disabled={!quoteFrom.trim() || parseMoneyInput(quotePrice) == null}>
              Add
            </Button>
          </form>
        </section>

        <p className="flex gap-2 px-1 text-xs text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          <span>{INSURANCE_ADVICE_NOTE}</span>
        </p>

        {policy.renews_on && (
          <Button
            className="h-11 w-full rounded-full"
            onClick={() => {
              api.renew(policy);
              onOpenChange(false);
            }}
          >
            {renewButtonLabel(policy, api.home)}
          </Button>
        )}
      </div>
    </BottomSheet>
  );
}
