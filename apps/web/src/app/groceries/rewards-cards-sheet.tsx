'use client';

// Rewards cards: the household's loyalty cards (Flybuys, Everyday Rewards...)
// in one bottom sheet off the Groceries header (M4), mirroring mobile's
// rewards-cards-sheet.tsx. Three views: the card list, one card shown as a
// scannable code with the screen held awake, and the add/edit form. Opened
// with `initialCardId` it lands straight on that card, so a household with
// one card is one tap from the list to the till.

import { ChevronLeft, Plus, WalletCards } from "@/components/ui/icons";
import {
  LOYALTY_CARD_FORMATS,
  useRewardsCardsSheet,
  useTillCardForm,
  type RewardsCardsSheetProps,
  type TillCardFormProps,
  formatLoyaltyNumber,
  loyaltyFormatLabel,
  loyaltyNumberTail,
} from '@homeup/core';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SegmentedControl } from '@/components/ui/segmented-control';
import {
  ListGroup,
  ListItem,
  ListItemContent,
  ListItemLeading,
  ListItemMeta,
  ListItemTitle,
} from '@/components/ui/list-item';
import { CardCode } from '@/components/card-code';
import { useWakeLock } from '@/lib/wake-lock';

export function RewardsCardsSheet(props: RewardsCardsSheetProps) {
  const { open, onOpenChange, cards } = props;
  const sheet = useRewardsCardsSheet(props);
  const { view, shown } = sheet;
  useWakeLock(open && !!shown);

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      overlayClassName="bg-black/40"
      className="max-h-[88dvh] overflow-y-auto rounded-t-2xl border-t border-border bg-popover px-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-popover-foreground shadow-2xl shadow-black/50 sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border sm:pt-4"
      handleClassName="sm:hidden"
      popupProps={{ 'aria-label': 'Rewards cards' }}
    >
      {view.kind === 'list' && (
        <div className="space-y-3 pt-1">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Rewards cards</p>
          <ListGroup
            bordered={false}
            footer={
              <ListItem asChild className="cursor-pointer rounded-lg hover:bg-muted/50">
                <button type="button" onClick={sheet.add} className="text-left">
                  <ListItemLeading>
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl">
                      <Plus className="h-[18px] w-[18px] text-primary" />
                    </span>
                  </ListItemLeading>
                  <ListItemContent className="self-center">
                    <ListItemTitle className="text-primary">Add card</ListItemTitle>
                  </ListItemContent>
                </button>
              </ListItem>
            }
          >
            {cards.map((card) => (
              <ListItem key={card.id} asChild className="cursor-pointer rounded-lg hover:bg-muted/50">
                <button type="button" onClick={() => sheet.show(card.id)} className="text-left">
                  <ListItemLeading>
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                      <WalletCards className="h-[18px] w-[18px]" />
                    </span>
                  </ListItemLeading>
                  <ListItemContent>
                    <ListItemTitle>{card.name}</ListItemTitle>
                    <ListItemMeta>
                      <span>{loyaltyFormatLabel(card.format)}</span>
                      <span className="font-mono">{loyaltyNumberTail(card.number)}</span>
                    </ListItemMeta>
                  </ListItemContent>
                </button>
              </ListItem>
            ))}
          </ListGroup>
        </div>
      )}

      {view.kind === 'show' && shown && (
        <div className="space-y-4 pt-1">
          <BackRow label={sheet.backLabel} onClick={sheet.back} />
          <div>
            <p className="font-heading text-base font-semibold text-foreground">{shown.name}</p>
            <p className="text-xs text-muted-foreground">Turn your brightness up if it won&apos;t scan</p>
          </div>
          <CardCode number={shown.number} format={shown.format} />
          <p className="select-all text-center font-mono text-lg tabular-nums text-foreground">
            {formatLoyaltyNumber(shown.number)}
          </p>
          <div className="flex justify-between pt-2">
            <Button variant="ghost" className="h-11" onClick={() => sheet.edit(shown)}>
              Edit
            </Button>
            <Button
              variant="ghost"
              className="h-11 text-destructive hover:text-destructive"
              onClick={() => void sheet.remove(shown)}
            >
              Remove
            </Button>
          </div>
        </div>
      )}

      {view.kind === 'edit' && (
        <CardForm key={sheet.formKey} {...sheet.form} />
      )}
    </BottomSheet>
  );
}

function BackRow({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="-ml-1 flex min-h-11 items-center gap-1 pr-3 text-sm text-muted-foreground hover:text-foreground"
    >
      <ChevronLeft className="h-[18px] w-[18px]" />
      {label}
    </button>
  );
}

function CardForm({ card, showBack, onBack, onSubmit }: TillCardFormProps) {
  const { name, setName, number, setNumber, format, setFormat, nameError, numberError, submit } = useTillCardForm({ card, onSubmit });

  return (
    <form
      className="space-y-4 pt-1"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {showBack ? (
        <BackRow label={card ? card.name : 'Rewards cards'} onClick={onBack} />
      ) : (
        <p className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Rewards cards</p>
      )}
      <div>
        <p className="font-heading text-base font-semibold text-foreground">{card ? 'Edit card' : 'Add a card'}</p>
        {!card && (
          <p className="text-xs text-muted-foreground">
            Type the number under the barcode. Everyone in your household can show it.
          </p>
        )}
      </div>
      <label className="block space-y-1.5">
        <span className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Name</span>
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Flybuys" className="h-11" />
        {nameError && <span className="block text-xs text-destructive">{nameError}</span>}
      </label>
      <label className="block space-y-1.5">
        <span className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Card number</span>
        <Input
          value={number}
          onChange={(e) => setNumber(e.target.value)}
          placeholder="6008 1234 5678 9012"
          className="h-11 font-mono"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
        />
        {numberError && <span className="block text-xs text-destructive">{numberError}</span>}
      </label>
      <div className="space-y-1.5">
        <span className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Code</span>
        <SegmentedControl options={LOYALTY_CARD_FORMATS} value={format} onChange={setFormat} ariaLabel="Code type" />
        <p className="text-xs text-muted-foreground">
          Barcode suits most cards, Flybuys and Everyday Rewards included. Pick QR if the card shows a square code, or EAN-13 only if the card says so.
        </p>
      </div>
      <Button type="submit" className="h-11 w-full">
        {card ? 'Save' : 'Add card'}
      </Button>
    </form>
  );
}
