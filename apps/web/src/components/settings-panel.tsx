"use client";

// Hearth v2 settings panel shell, shared by every Settings panel so they all
// read as one system: one bordered rounded-3xl card per panel (H4), a header
// of a neutral 36px glyph tile + a Title-step name (+ optional trailing
// action), an optional muted description, then the panel body. Inside, rows
// sit on an inset fill (`SettingsInset`), never a second border.
// Inside the Settings tabs (`SettingsTint`) the glyph tile wears the panel's
// own hue (core settingsPanelHue); in a module's settings sheet it stays
// neutral.
// Native twin: apps/mobile/src/features/settings/panels/settings-panel.tsx.

import * as React from "react";
import { Check, ChevronDown } from "@/components/ui/icons";
import { settingsPanelHue, type SectionHue } from "@homeup/core";
import { Switch } from "@/components/ui/switch";
import { LeadingTile } from "@/components/ui/leading-tile";
import { cn } from "@/lib/utils";

type PanelIcon = React.ComponentType<{ className?: string; strokeWidth?: number }>;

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
      <div className="divide-y divide-border/60 overflow-hidden rounded-3xl border border-border/60 bg-card text-card-foreground shadow-[var(--card-shadow)] empty:hidden">
        {children}
      </div>
    </FoldContext.Provider>
  );
}

/**
 * The Settings tabs colour each panel's tile (Guy, 2026-11-08: the tabs read
 * drab). A module's settings sheet has no tint, so its panels keep the
 * neutral tile under the module's own colour.
 */
const TintContext = React.createContext(false);

export function SettingsTint({ children }: { children: React.ReactNode }) {
  return <TintContext.Provider value>{children}</TintContext.Provider>;
}

function PanelTile({ Icon, hue }: { Icon: PanelIcon; hue?: SectionHue }) {
  if (hue) return <LeadingTile hue={hue} Icon={Icon} size="md" />;
  return (
    <span
      aria-hidden
      className="flex size-9 shrink-0 items-center justify-center rounded-[11px] bg-muted text-muted-foreground"
    >
      <Icon className="size-[18px]" strokeWidth={2.1} />
    </span>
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
  icon?: PanelIcon;
  title: React.ReactNode;
  description?: React.ReactNode;
  /** The current value, shown on the folded row (E2). */
  summary?: React.ReactNode;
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
    const bodyId = `${id}-body`;
    return (
      <section className={className}>
        <h2 className="m-0">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => fold.toggle(id)}
          className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-accent/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5"
        >
          {Icon && <PanelTile Icon={Icon} hue={tint && typeof title === "string" ? settingsPanelHue(title) : undefined} />}
          <span className="flex min-w-0 flex-1 items-center gap-1.5 font-heading text-base font-semibold text-foreground">
            {title}
          </span>
          {summary && !open && <span className="max-w-[45%] truncate text-sm text-muted-foreground">{summary}</span>}
          <ChevronDown
            aria-hidden
            className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-[var(--motion-fast)]", open && "rotate-180")}
          />
        </button>
        </h2>
        {open && (
          <div id={bodyId} className="space-y-4 px-4 pb-4 sm:px-5 sm:pb-5">
            {(description || action) && (
              <div className="flex items-start gap-3">
                {description && <p className="min-w-0 flex-1 text-sm text-muted-foreground">{description}</p>}
                {action && <div className="ml-auto shrink-0">{action}</div>}
              </div>
            )}
            {children}
          </div>
        )}
      </section>
    );
  }
  return (
    <section
      className={cn(
        "space-y-4 rounded-3xl border border-border/60 bg-card p-4 text-card-foreground shadow-[var(--card-shadow)] sm:p-5",
        className
      )}
    >
      <div className="space-y-2">
        <div className="flex min-h-9 items-center gap-3">
          {Icon && <PanelTile Icon={Icon} hue={tint && typeof title === "string" ? settingsPanelHue(title) : undefined} />}
          <h2 className="flex min-w-0 flex-1 items-center gap-1.5 font-heading text-base font-semibold text-foreground">
            {title}
          </h2>
          {action && <div className="shrink-0">{action}</div>}
        </div>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  );
}

/** H4 inset group: the panel owns the border, rows sit on a fill with hairlines. */
export function SettingsInset({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn("divide-y divide-border/60 overflow-hidden rounded-xl bg-muted/30", className)}
      {...props}
    />
  );
}

/** Micro label heading a group inside a panel (T4: >= 10.5px, +0.1em). */
export function SettingsLabel({ className, ...props }: React.ComponentProps<"p">) {
  return (
    <p
      className={cn("px-1 text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground", className)}
      {...props}
    />
  );
}

/** An on/off setting: title + optional caption, the app's Switch trailing. */
export function SettingsSwitchRow({
  title,
  description,
  checked,
  onChange,
  disabled,
  className,
}: {
  title: string;
  description?: React.ReactNode;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("flex min-h-[52px] items-center gap-3 px-3.5 py-3", disabled && "opacity-60", className)}>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-foreground">{title}</p>
        {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
      </div>
      <Switch checked={checked} onChange={onChange} disabled={disabled} label={title} />
    </div>
  );
}

/**
 * A setting with one thing to do ("Name", "Ava", Edit). In a tab that folds its
 * panels it is a row of its own between them; `title` picks its tile's colour.
 */
export function SettingsActionRow({
  icon: Icon,
  title,
  value,
  action,
  onPress,
  disabled,
}: {
  icon: PanelIcon;
  title: string;
  value?: string;
  action: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const tint = React.useContext(TintContext);
  return (
    <button
      type="button"
      onClick={onPress}
      disabled={disabled}
      className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-accent/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:opacity-50 sm:px-5"
    >
      <PanelTile Icon={Icon} hue={tint ? settingsPanelHue(title) : undefined} />
      <span className="min-w-0 flex-1">
        <span className="block font-heading text-base font-semibold text-foreground">{title}</span>
        {value && <span className="block truncate text-xs text-muted-foreground">{value}</span>}
      </span>
      <span className="shrink-0 text-sm font-medium text-primary">{action}</span>
    </button>
  );
}

/**
 * One choice in a pick-one list (E3: selection = accent check). Used where a
 * segmented control would overflow at phone width.
 */
export function SettingsChoiceRow({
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
  title: React.ReactNode;
  description?: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      disabled={disabled}
      className="flex min-h-[52px] w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:opacity-50"
    >
      {leading && <span className="flex shrink-0 items-center justify-center text-muted-foreground">{leading}</span>}
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-foreground">{title}</span>
        {description && <span className="mt-0.5 block text-xs text-muted-foreground">{description}</span>}
      </span>
      <Check
        aria-hidden
        className={cn("size-4 shrink-0 text-primary transition-opacity", selected ? "opacity-100" : "opacity-0")}
      />
    </button>
  );
}

/** The app's own checkbox (multi-select lists): a rounded box, accent when on. */
export function SettingsCheckbox({
  checked,
  onChange,
  disabled,
  children,
  className,
}: {
  checked: boolean;
  onChange: () => void;
  disabled?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={onChange}
      disabled={disabled}
      className={cn(
        "flex min-h-10 w-full items-center gap-3 px-3.5 py-2 text-left text-sm transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
    >
      <span
        aria-hidden
        className={cn(
          "flex size-[18px] shrink-0 items-center justify-center rounded-[5px] border-2 transition-colors",
          checked ? "border-primary bg-primary text-primary-foreground" : "border-border"
        )}
      >
        {checked && <Check className="size-3" strokeWidth={3} />}
      </span>
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </button>
  );
}

/** "Saving…" whisper for debounce-saved fields. */
export function SavingHint({ show }: { show: boolean }) {
  if (!show) return null;
  return <p className="px-1 text-xs text-muted-foreground">Saving…</p>;
}
