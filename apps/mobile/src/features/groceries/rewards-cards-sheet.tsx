// Rewards cards: the household's loyalty cards (Flybuys, Everyday Rewards...)
// in one bottom sheet off the Groceries header (M4). Three views: the card list,
// one card shown as a scannable code with the screen held awake, and the
// add/edit form. Opened with `initialCardId` it lands straight on that card,
// so a household with one card is one tap from the list to the till.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { ChevronLeft, Plus, WalletCards } from '@homeup/ui/src/icons';
import {
  BottomSheet,
  BottomSheetScrollView,
  Button,
  CardCode,
  Input,
  ListGroup,
  ListItem,
  ListItemContent,
  ListItemLeading,
  ListItemMeta,
  ListItemTitle,
  SegmentedControl,
  Text,
  withSheetPresence,
} from '@homeup/ui';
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
import { useKeepAwakeWhile } from '@/lib/device/keep-awake-while';

function RewardsCardsSheetBody(props: RewardsCardsSheetProps) {
  const { open, onOpenChange, cards } = props;
  const sheet = useRewardsCardsSheet(props);
  const { view, shown } = sheet;
  useKeepAwakeWhile(open && !!shown, 'rewards-card');

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} className="max-h-[88%]">
      {/* Scrolls so the form's Save button stays reachable on short screens
          and above the keyboard. */}
      <BottomSheetScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="px-4 pb-6">
      {view.kind === 'list' && (
        <View className="gap-3 pt-1">
          <Text className="text-micro-label uppercase text-muted-foreground">Rewards cards</Text>
          <ListGroup
            bordered={false}
            footer={
              <ListItem onPress={sheet.add}>
                <ListItemLeading>
                  <View className="size-9 items-center justify-center rounded-xl">
                    <Plus size={18} className="text-primary" />
                  </View>
                </ListItemLeading>
                <ListItemContent className="self-center">
                  <ListItemTitle className="text-primary">Add card</ListItemTitle>
                </ListItemContent>
              </ListItem>
            }
          >
            {cards.map((card) => (
              <ListItem key={card.id} onPress={() => sheet.show(card.id)}>
                <ListItemLeading>
                  <View className="size-9 items-center justify-center rounded-xl bg-muted">
                    <WalletCards size={18} className="text-muted-foreground" />
                  </View>
                </ListItemLeading>
                <ListItemContent>
                  <ListItemTitle>{card.name}</ListItemTitle>
                  <ListItemMeta>
                    <Text className="text-caption text-muted-foreground">{loyaltyFormatLabel(card.format)}</Text>
                    <Text className="font-mono text-caption text-muted-foreground">{loyaltyNumberTail(card.number)}</Text>
                  </ListItemMeta>
                </ListItemContent>
              </ListItem>
            ))}
          </ListGroup>
        </View>
      )}

      {view.kind === 'show' && shown && (
        <View className="gap-4 pt-1">
          <SheetBackRow label={sheet.backLabel} onPress={sheet.back} />
          <View className="gap-0.5">
            <Text className="font-heading text-title text-foreground">{shown.name}</Text>
            <Text className="text-caption text-muted-foreground">Turn your brightness up if it won&apos;t scan</Text>
          </View>
          <CardCode number={shown.number} format={shown.format} />
          <Text selectable className="text-center font-mono text-lg tabular-nums text-foreground">
            {formatLoyaltyNumber(shown.number)}
          </Text>
          <View className="flex-row justify-between pt-2">
            <Button variant="ghost" onPress={() => sheet.edit(shown)}>Edit</Button>
            <Button
              variant="ghost"
              textClassName="text-destructive"
              onPress={() => void sheet.remove(shown)}
            >
              Remove
            </Button>
          </View>
        </View>
      )}

      {view.kind === 'edit' && (
        <CardForm key={sheet.formKey} {...sheet.form} />
      )}
      </BottomSheetScrollView>
    </BottomSheet>
  );
}

function SheetBackRow({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" className="-ml-1 min-h-11 flex-row items-center gap-1 self-start pr-3">
      <ChevronLeft size={18} className="text-muted-foreground" />
      <Text className="text-sm text-muted-foreground">{label}</Text>
    </Pressable>
  );
}

function CardForm({ card, showBack, onBack, onSubmit }: TillCardFormProps) {
  const { name, setName, number, setNumber, format, setFormat, nameError, numberError, submit } = useTillCardForm({ card, onSubmit });

  return (
    <View className="gap-4 pt-1">
      {showBack ? (
        <SheetBackRow label={card ? card.name : 'Rewards cards'} onPress={onBack} />
      ) : (
        <Text className="text-micro-label uppercase text-muted-foreground">Rewards cards</Text>
      )}
      <View className="gap-0.5">
        <Text className="font-heading text-title text-foreground">{card ? 'Edit card' : 'Add a card'}</Text>
        {!card && (
          <Text className="text-caption text-muted-foreground">
            Type the number under the barcode. Everyone in your household can show it.
          </Text>
        )}
      </View>
      <View className="gap-1.5">
        <Text className="text-micro-label uppercase text-muted-foreground">Name</Text>
        <Input value={name} onChangeText={setName} placeholder="Flybuys" className="h-11" autoCapitalize="words" />
        {nameError && <Text className="text-caption text-destructive">{nameError}</Text>}
      </View>
      <View className="gap-1.5">
        <Text className="text-micro-label uppercase text-muted-foreground">Card number</Text>
        <Input
          value={number}
          onChangeText={setNumber}
          placeholder="6008 1234 5678 9012"
          className="h-11 font-mono"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType={format === 'qr' ? 'default' : 'visible-password'}
          onSubmitEditing={submit}
        />
        {numberError && <Text className="text-caption text-destructive">{numberError}</Text>}
      </View>
      <View className="gap-1.5">
        <Text className="text-micro-label uppercase text-muted-foreground">Code</Text>
        <SegmentedControl
          options={LOYALTY_CARD_FORMATS}
          value={format}
          onChange={setFormat}
          accessibilityLabel="Code type"
        />
        <Text className="text-caption text-muted-foreground">
          Barcode suits most cards, Flybuys and Everyday Rewards included. Pick QR if the card shows a square code, or EAN-13 only if the card says so.
        </Text>
      </View>
      <Button className="h-11" onPress={submit}>
        {card ? 'Save' : 'Add card'}
      </Button>
    </View>
  );
}

/** Renders nothing while closed (ui SheetPresence), so a screen that keeps it mounted pays nothing for it (HOUP-966). */
export const RewardsCardsSheet = withSheetPresence(RewardsCardsSheetBody);
