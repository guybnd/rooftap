"use client";

import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import styles from "./landing.module.css";

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
}

/**
 * The site's one segmented control: a sunk well with the chosen option raised
 * in it. The hero's Phone/Desktop switch and the top bar's look switch use it.
 * It is a radio group: Tab reaches the chosen option, the arrow keys move the
 * choice, and a screen reader hears "<label>, radio group" and each option's
 * checked state.
 */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  pill = false,
  className,
}: {
  label: string;
  value: T;
  options: readonly SegmentedOption<T>[];
  onChange: (value: T) => void;
  /** Fully rounded, as in the top bar. */
  pill?: boolean;
  className?: string;
}) {
  const group = useRef<HTMLDivElement>(null);
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (i + step + options.length) % options.length;
    onChange(options[next].value);
    group.current?.querySelectorAll<HTMLButtonElement>("button")[next]?.focus();
  };
  return (
    <div ref={group} className={cn(styles.deviceSwitch, pill && styles.segPill, className)} role="radiogroup" aria-label={label}>
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => onKey(e, i)}
            className={cn(styles.deviceOption, on && styles.deviceOn)}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
