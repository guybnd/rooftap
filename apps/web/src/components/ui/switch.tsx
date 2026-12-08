"use client";

// HOUP-327: web's parallel-kit Switch (apps/web does not consume @homeup/ui in
// component code, so this is web's own copy of the universal one in
// packages/ui/src/components/switch.tsx). Every web screen with an on/off row
// imports it.
//
// HOUP-695: under Pop, Vapor and Graphite it wears the look Guy picked (a thin
// outlined track, a big knob with a tick or a dash). The CSS for that comes
// from core's switch-look.ts through lib/switch-css.ts, keyed on
// `data-slot="switch"`, so the classes below are only the Hearth switch.

import { SWITCH_KNOB } from "@homeup/core";
import { cn } from "@/lib/utils";

export interface SwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  disabled?: boolean;
  className?: string;
}

const G = SWITCH_KNOB.glyph;

export function Switch({ checked, onChange, label, disabled, className }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      data-slot="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        // The on fill goes through aria-checked: Pop styles any button that carries the plain primary fill class as a sticker button.
        "relative h-5 w-9 shrink-0 rounded-full bg-muted-foreground/30 transition-colors aria-checked:bg-primary disabled:opacity-50",
        className,
      )}
    >
      <span
        data-part="knob"
        className={cn(
          "absolute top-0.5 left-0 h-4 w-4 rounded-full bg-white shadow transition-transform",
          checked ? "translate-x-[18px]" : "translate-x-0.5",
        )}
      >
        {(["on", "off"] as const).map((mark) => (
          <svg key={mark} data-part="glyph" data-mark={mark} className="hidden" viewBox={`0 0 ${G.viewBox} ${G.viewBox}`} fill="none" aria-hidden="true">
            <path d={G[mark]} strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ))}
      </span>
    </button>
  );
}
