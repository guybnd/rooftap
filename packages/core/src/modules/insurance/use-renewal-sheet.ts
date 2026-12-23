'use client';

// "Check prices" before an insurance renewal, for both apps: the price from
// the letter, what to check, where to compare and the quotes the household got.

import { useState } from 'react';
import { todayISO } from '../../date-utils';
import { compareSites, parseMoneyInput, renewalChangeLine, renewalChecks, type InsurancePolicy } from './insurance';
import type { InsuranceApi } from './use-insurance';

export interface RenewalSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  policy: InsurancePolicy;
  api: InsuranceApi;
  region?: string | null;
}

export function useRenewalSheet({ policy, api, region, onOpenChange }: Omit<RenewalSheetProps, 'open'>) {
  const [price, setPrice] = useState('');
  const [quoteFrom, setQuoteFrom] = useState('');
  const [quotePrice, setQuotePrice] = useState('');
  const priceCents = parseMoneyInput(price);
  const quoteCents = parseMoneyInput(quotePrice);
  const canSavePrice = priceCents != null;
  const canAddQuote = !!quoteFrom.trim() && quoteCents != null;
  return {
    changeLine: renewalChangeLine(policy, api.home),
    /** The new price is above today's. */
    rising: (policy.renewal_premium_cents ?? 0) > (policy.premium_cents ?? Infinity),
    checks: renewalChecks(policy, api.home),
    sites: compareSites(policy.kind, policy.country ?? region ?? undefined),
    claimsHref: policy.claims_phone ? `tel:${policy.claims_phone.replace(/\s+/g, '')}` : null,
    price,
    setPrice,
    canSavePrice,
    savePrice: () => {
      if (!canSavePrice) return;
      api.patch(policy.id, { renewal_premium_cents: priceCents });
      setPrice('');
    },
    quoteFrom,
    setQuoteFrom,
    quotePrice,
    setQuotePrice,
    canAddQuote,
    addQuote: () => {
      if (!canAddQuote) return;
      api.logQuote(policy, { provider: quoteFrom.trim(), cents: quoteCents, on: todayISO() });
      setQuoteFrom('');
      setQuotePrice('');
    },
    renew: () => {
      api.renew(policy);
      onOpenChange(false);
    },
  };
}
