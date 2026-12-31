// Hearth v2 settings panel shell (native twin of apps/web's
// components/settings-panel.tsx): one bordered rounded-3xl card per panel
// (H4), a header of a neutral 36px glyph tile + a Title-step name (+ optional
// trailing action), an optional muted description, then the body. Rows sit on
// an inset fill (`SettingsInset`), never a second border. Inside the Settings
// tabs (`SettingsTint`) the glyph tile wears the panel's own hue (core
// settingsPanelHue); in a module's settings sheet it stays neutral.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { Check, ChevronDown, type IconComponent } from '@homeup/ui/src/icons';
import { Card, LeadingTile, ListGroup, ListItem, ListItemContent, ListItemLeading, ListItemMeta, ListItemTitle, ListItemTrailing, Switch, Text, cn, haptics, usePopInk, useThemeMaterial, memoRow } from '@homeup/ui';
import { settingsPanelHue, type SectionHue } from '@homeup/core';

/**
 * Settings tabs fold their panels (HOUP-616): inside a `SettingsFold` each
 * panel shows as its header row only, and one opens at a time under its
 * header. Module settings sheets and pages have no fold, so they show open.
 */
const FoldContext = React.createContext<{ open: string | null; toggle: (id: string) => void } | null>(null);

export function SettingsFold({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = React.useState<string | null>(null);
  const toggle = React.useCallback((id: string) => setOpen((cur) => (cur === id ? null : id)), []);
  const value = React.useMemo(() => ({ open, toggle }), [open, toggle]);
  // One group with hairlines between the folded rows (H4: one border level).
  return (
    <FoldContext.Provider value={value}>
      <Card className="gap-0 rounded-3xl py-0">
        {/* Every folded row draws its own top hairline; this hides the first. */}
        <View style={{ marginTop: -1 }}>{children}</View>
      </Card>
    </FoldContext.Provider>
  );
}

/** The Settings tabs colour each panel's tile (Guy, 2026-11-08: the tabs read drab). */
const TintContext = React.createContext(false);

export function SettingsTint({ children }: { children: React.ReactNode }) {
  return <TintContext.Provider value>{children}</TintContext.Provider>;
}

function PanelTile({ Icon, hue }: { Icon: IconComponent; hue?: SectionHue }) {
  if (hue) return <LeadingTile hue={hue} Icon={Icon} size="md" />;
  return (
    <View className="size-9 items-center justify-center rounded-[11px] bg-muted">
      <Icon size={18} strokeWidth={2.1} className="text-muted-foreground" />
    </View>
  );
}

export function SettingsPanel({
  icon: Icon,
  title,
  description,
  summary,
  action,
  className,
  children,
}: {
  icon?: IconComponent;
  /** A string renders at the Title step; pass a node for an editable title. */
  title: React.ReactNode;
  description?: React.ReactNode;
  /** The current value, shown on the folded row (E2). */
  summary?: string | null;
  /** Right-aligned header control (e.g. "Add agent"). */
  action?: React.ReactNode;
  className?: string;
  children?: React.ReactNode;
}) {
  const fold = React.useContext(FoldContext);
  const tint = React.useContext(TintContext);
  const id = React.useId();
  if (fold) {
    const open = fold.open === id;
    const label = typeof title === 'string' ? title : undefined;
    return (
      <View className={cn('border-t border-border', className)}>
        <Pressable
          onPress={() => {
            haptics.select();
            fold.toggle(id);
          }}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ expanded: open }}
          className="min-h-14 flex-row items-center gap-3 px-4 py-2.5 active:bg-accent/30"
        >
          {Icon && <PanelTile Icon={Icon} hue={tint && typeof title === 'string' ? settingsPanelHue(title) : undefined} />}
          <View className="min-w-0 flex-1 flex-row items-center gap-1.5">
            {typeof title === 'string' ? (
              <Text numberOfLines={1} className="font-heading text-title font-semibold text-foreground">
                {title}
              </Text>
            ) : (
              title
            )}
          </View>
          {!!summary && !open && (
            <Text numberOfLines={1} className="max-w-[45%] text-caption text-muted-foreground">
              {summary}
            </Text>
          )}
          <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}>
            <ChevronDown size={16} className="text-muted-foreground" />
          </View>
        </Pressable>
        {open && (
          <View className="gap-4 px-4 pb-4">
            {(description || action) && (
              <View className="flex-row items-start gap-3">
                <View className="min-w-0 flex-1">
                  {typeof description === 'string' ? (
                    <Text className="text-body text-muted-foreground">{description}</Text>
                  ) : (
                    description
                  )}
                </View>
                {action}
              </View>
            )}
            {children}
          </View>
        )}
      </View>
    );
  }
  return (
    <Card className={cn('gap-4 rounded-3xl px-4', className)}>
      <View className="gap-2">
        <View className="min-h-9 flex-row items-center gap-3">
          {Icon && <PanelTile Icon={Icon} hue={tint && typeof title === 'string' ? settingsPanelHue(title) : undefined} />}
          <View className="min-w-0 flex-1 flex-row items-center gap-1.5">
            {typeof title === 'string' ? (
              <Text numberOfLines={1} className="font-heading text-title font-semibold text-foreground">
                {title}
              </Text>
            ) : (
              title
            )}
          </View>
          {action}
        </View>
        {typeof description === 'string' ? (
          <Text className="text-body text-muted-foreground">{description}</Text>
        ) : (
          description
        )}
      </View>
      {children}
    </Card>
  );
}

/**
 * A setting with one thing to do ("Name", "Ava", Edit). In a tab that folds its
 * panels it is a row of its own between them; `title` picks its tile's colour.
 */
function SettingsActionRowView({
  icon: Icon,
  title,
  value,
  action,
  onPress,
  disabled,
}: {
  icon: IconComponent;
  title: string;
  value?: string;
  action: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const tint = React.useContext(TintContext);
  return (
    <Pressable
      onPress={() => {
        haptics.select();
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={value ? `${title}, ${value}, ${action}` : `${title}, ${action}`}
      className="min-h-14 flex-row items-center gap-3 border-t border-border px-4 py-2.5 active:bg-accent/30 disabled:opacity-50"
    >
      <PanelTile Icon={Icon} hue={tint ? settingsPanelHue(title) : undefined} />
      <View className="min-w-0 flex-1">
        <Text numberOfLines={1} className="font-heading text-title font-semibold text-foreground">
          {title}
        </Text>
        {!!value && (
          <Text numberOfLines={1} className="text-caption text-muted-foreground">
            {value}
          </Text>
        )}
      </View>
      <Text className="shrink-0 text-sm font-medium text-primary">{action}</Text>
    </Pressable>
  );
}

/** Draws again only when what it shows changes (ui memoRow), not on every render of the screen around it. */
export const SettingsActionRow = memoRow(SettingsActionRowView);

/** H4 inset group: the panel owns the border, rows sit on a fill with hairlines. */
export function SettingsInset({ className, style, ...props }: React.ComponentProps<typeof ListGroup>) {
  // Pop (Guy, Dec 5: "Rough"): a grey fill reads muddy on a coloured card,
  // so the rows sit on the card itself inside one ink frame.
  const pop = useThemeMaterial().pop;
  const ink = usePopInk();
  return (
    <ListGroup
      bordered={false}
      className={cn('overflow-hidden rounded-xl', !pop && 'bg-muted/30', className)}
      // The border width stays set on every theme: on Android, dropping it
      // from this overflow-hidden view (a switch from Pop or Vapor) left the
      // rows unpainted and untouchable, an empty panel.
      style={[{ borderWidth: pop ? 2 : 0 }, pop && { borderColor: ink, borderRadius: 14 }, style]}
      {...props}
    />
  );
}

/** Draws again only when what it shows changes (ui memoRow), not on every render of the screen around it. */
export const SettingsReadingRow = memoRow(SettingsReadingRowView);

/**
 * A read-only reading: a title, a caption of detail under it and the value at
 * the end, in tabular numbers. The About panels that measure this phone (Page
 * switches, Memory) list their readings with it. With `onPress` it reads again.
 */
function SettingsReadingRowView({ title, meta, value, onPress }: { title: string; meta?: string; value: string; onPress?: () => void }) {
  return (
    <ListItem onPress={onPress} accessibilityLabel={onPress ? `${title}, ${value}` : undefined} className="min-h-12 items-center px-3.5 py-2.5">
      <ListItemContent>
        <ListItemTitle>{title}</ListItemTitle>
        {meta ? (
          <ListItemMeta>
            <Text className="text-caption tabular-nums text-muted-foreground">{meta}</Text>
          </ListItemMeta>
        ) : null}
      </ListItemContent>
      <ListItemTrailing className="mt-0">
        <Text numberOfLines={1} className="text-caption tabular-nums text-muted-foreground">
          {value}
        </Text>
      </ListItemTrailing>
    </ListItem>
  );
}

/** Micro label heading a group inside a panel (T4: 10.5px, +0.1em). */
export function SettingsLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <Text className={cn('px-1 text-micro-label uppercase text-muted-foreground', className)}>{children}</Text>;
}

/** Draws again only when what it shows changes (ui memoRow), not on every render of the screen around it. */
export const SettingsSwitchRow = memoRow(SettingsSwitchRowView);

/** An on/off setting: title + optional caption, the app's Switch trailing. Tapping the row flips it too. */
function SettingsSwitchRowView({
  leading,
  title,
  description,
  checked,
  onChange,
  disabled,
}: {
  /** A picture in front, such as a LeadingTile. */
  leading?: React.ReactNode;
  title: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  // The Switch fires its own select(); a tap on the row around it matches.
  return (
    <ListItem
      onPress={() => {
        haptics.select();
        onChange(!checked);
      }}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityLabel={title}
      accessibilityState={{ checked, disabled: !!disabled }}
      className={cn('min-h-[52px] items-center px-3.5', disabled && 'opacity-60')}
    >
      {leading && <ListItemLeading className="mt-0">{leading}</ListItemLeading>}
      <ListItemContent>
        <Text className="text-sm font-medium text-foreground">{title}</Text>
        {description ? <Text className="text-caption text-muted-foreground">{description}</Text> : null}
      </ListItemContent>
      <ListItemTrailing>
        <Switch checked={checked} onChange={onChange} disabled={disabled} label={title} />
      </ListItemTrailing>
    </ListItem>
  );
}

/** Draws again only when what it shows changes (ui memoRow), not on every render of the screen around it. */
export const SettingsChoiceRow = memoRow(SettingsChoiceRowView);

/** One choice in a pick-one list (E3: selection = accent check). */
function SettingsChoiceRowView({
  selected,
  onSelect,
  leading,
  title,
  description,
  disabled,
}: {
  selected: boolean;
  onSelect: () => void;
  leading?: React.ReactNode;
  title: string;
  description?: string;
  disabled?: boolean;
}) {
  return (
    <ListItem
      onPress={() => {
        if (!selected) haptics.select();
        onSelect();
      }}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityLabel={title}
      accessibilityState={{ selected, disabled: !!disabled }}
      className={cn('min-h-[52px] items-center px-3.5', disabled && 'opacity-50')}
    >
      {leading ? <ListItemLeading className="mt-0">{leading}</ListItemLeading> : null}
      <ListItemContent>
        <Text className="text-sm font-medium text-foreground">{title}</Text>
        {description ? <Text className="text-caption text-muted-foreground">{description}</Text> : null}
      </ListItemContent>
      <ListItemTrailing>
        <View className={selected ? 'opacity-100' : 'opacity-0'}>
          <Check size={16} className="text-primary" />
        </View>
      </ListItemTrailing>
    </ListItem>
  );
}

/** The app's own checkbox (multi-select lists): a rounded box, accent when on. */
export function SettingsCheckbox({
  checked,
  onChange,
  disabled,
  children,
}: {
  checked: boolean;
  onChange: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <ListItem
      onPress={() => {
        haptics.tick();
        onChange();
      }}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled: !!disabled }}
      className={cn('min-h-11 items-center px-3.5 py-2', disabled && 'opacity-50')}
    >
      <View
        className={cn(
          'size-[18px] items-center justify-center rounded-[5px] border-2',
          checked ? 'border-primary bg-primary' : 'border-border'
        )}
      >
        {checked && <Check size={12} strokeWidth={3} className="text-primary-foreground" />}
      </View>
      <ListItemContent>{children}</ListItemContent>
    </ListItem>
  );
}

/** "Saving…" whisper for debounce-saved fields. */
export function SavingHint({ show }: { show: boolean }) {
  if (!show) return null;
  return <Text className="px-1 text-caption text-muted-foreground">Saving…</Text>;
}
