'use client';

// HOUP-435: the Scout brief (Hearth M4, a sheet with live controls). What
// they're after in their own words, a budget, when it's needed by and where
// they'll buy; "Find options" is the one primary (H2). A household without AI
// on its plan sees why and where to add its own key, never a dead button.
// Native twin: apps/mobile/src/features/shopper/scout-brief-sheet.tsx.
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Sparkles } from "@/components/ui/icons";
import {
  SCOUT_BRIEF_MAX,
  SCOUT_NEED_BY_OPTIONS,
  SCOUT_WHERE_LABELS,
  type ScoutPrefill,
  SCOUT_WHERE_OPTIONS,
  useScoutForm,
} from '@homeup/core';
import { ItemFormSheet, FormSection, FieldRow } from '@/components/ui/item-form-sheet';
import { Input } from '@/components/ui/input';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { startScout } from '@/lib/shopper-api';
import { cn } from '@/lib/utils';
import { KeepFromField } from './keep-from-field';

const SCOUT_SECTION = { id: 'shopper', Icon: Sparkles };

export function ScoutBriefSheet({
  isOpen,
  currency,
  prefill,
  onClose,
}: {
  isOpen: boolean;
  currency: string;
  /** A brief handed over from another section (a Home Setup item). */
  prefill?: ScoutPrefill | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const { form, set, symbol, toggleWhere, saving, error, canSubmit, submit } = useScoutForm({
    open: isOpen,
    currency,
    prefill,
    startScout,
    onStarted: (id) => {
      onClose();
      router.push(`/shopper/scout/${id}`);
    },
  });

  return (
    <ItemFormSheet
      section={SCOUT_SECTION}
      isOpen={isOpen}
      onClose={onClose}
      title="Scout"
      onSubmit={submit}
      submitLabel="Find options"
      saving={saving}
      canSubmit={canSubmit}
    >
      <FormSection>
        <FieldRow label="What are you after" htmlFor="scout-text" hint="Say what matters: size, room, must-haves, what you'll use it for.">
          <textarea
            id="scout-text"
            autoFocus
            value={form.text}
            onChange={(e) => set({ text: e.target.value })}
            maxLength={SCOUT_BRIEF_MAX}
            rows={3}
            placeholder="A 65 inch TV for a bright lounge, mostly films and footy"
            className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30"
          />
        </FieldRow>
        <div className="grid grid-cols-2 gap-3">
          <FieldRow label="Budget from" htmlFor="scout-from">
            <Input id="scout-from" inputMode="decimal" value={form.from} onChange={(e) => set({ from: e.target.value })} placeholder={`${symbol}1,500`} />
          </FieldRow>
          <FieldRow label="Up to" htmlFor="scout-up-to">
            <Input id="scout-up-to" inputMode="decimal" value={form.upTo} onChange={(e) => set({ upTo: e.target.value })} placeholder={`${symbol}2,000`} />
          </FieldRow>
        </div>
        <FieldRow label="Need it by">
          <SegmentedControl
            ariaLabel="Need it by"
            value={form.needBy}
            onChange={(needBy) => set({ needBy })}
            options={SCOUT_NEED_BY_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
          />
        </FieldRow>
        <FieldRow label="Where">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Where">
            {SCOUT_WHERE_OPTIONS.map((w) => {
              const on = form.where.includes(w);
              return (
                <button
                  key={w}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleWhere(w)}
                  className={cn(
                    'inline-flex h-9 items-center rounded-full border px-3.5 text-sm font-medium transition-colors',
                    on ? 'border-transparent bg-foreground text-background' : 'border-border text-muted-foreground hover:bg-muted',
                  )}
                >
                  {SCOUT_WHERE_LABELS[w]}
                </button>
              );
            })}
          </div>
        </FieldRow>
        {error ? (
          <p className="text-sm text-destructive">
            {error.message}
            {error.needsKey && (
              <>
                {' '}
                <Link href="/settings/integrations" className="font-medium text-primary underline-offset-2 hover:underline" onClick={onClose}>
                  Open AI keys
                </Link>
              </>
            )}
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">Uses your household&apos;s AI key or Plus. Takes about a minute.</p>
        )}
      </FormSection>
      <KeepFromField value={form.hiddenFrom} onChange={(hiddenFrom) => set({ hiddenFrom })} />
    </ItemFormSheet>
  );
}
