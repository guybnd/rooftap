"use client";

// The one time picker on the web (HOUP-726, epic HOUP-722): Guy's pick A
// "sticker drums with quick chips" from the picker pick page. The drums are
// the mock's own (mocks.js `drum`): native scroll snapping, a mouse drag for
// desktops, a tap on a number rolls it onto the band, one tick per number
// that passes the band. Sizes come from core picker-look.ts; the theme's
// look comes from lib/picker-css.ts on the data-slot parts. Phone twin:
// packages/ui/src/components/time-picker.tsx. The value is "HH:MM" 24 h.
import * as React from "react";
import {
  PICKER_CHIP,
  PICKER_DRUM,
  TIME_DRUM_HOURS,
  TIME_DRUM_MINUTES,
  TIME_DRUM_PERIODS,
  usePickerTime,
  sameTime,
  timeChipLabel,
  timeDrumIndexes,
} from "@homeup/core";
import { tick } from "@/lib/haptics";
import { cn } from "@/lib/utils";

const { row: ROW, rows: ROWS } = PICKER_DRUM;
const HEIGHT = ROW * ROWS;
const [FADE_A, FADE_B] = PICKER_DRUM.fade;
const SNAP = "y mandatory";
const MASK = `linear-gradient(transparent, #000 ${FADE_A * 100}%, #000 ${FADE_B * 100}%, transparent)`;

export interface TimePickerProps {
  /** "HH:MM" 24 h (or "HH:MM:SS"); the drums start on 9:00 when it is empty. */
  value: string;
  onChange: (value: string) => void;
  /** Quick chips over the drums, as "HH:MM" ("07:30"). None by default. */
  presets?: readonly string[];
  className?: string;
}

export function TimePicker({ value, onChange, presets, className }: TimePickerProps) {
  // Time state, echo rule and reporting: core use-picker-time.ts (shared with the phone).
  const { time, move, pick } = usePickerTime(value, onChange);
  const idx = timeDrumIndexes(time);
  const B = PICKER_DRUM.band;
  return (
    <div className={className}>
      {presets && presets.length > 0 ? (
        <PickerChips
          label="Quick times"
          options={presets.map((p) => ({ key: p, label: timeChipLabel(p), on: sameTime(p, time) }))}
          onPick={pick}
        />
      ) : null}
      <div className="relative flex select-none items-center justify-center" style={{ height: HEIGHT, gap: PICKER_DRUM.gap }}>
        <div
          aria-hidden
          data-slot="picker-band"
          className="pointer-events-none absolute bg-primary"
          style={{ left: B.inset, right: B.inset, top: ROW, height: ROW, borderRadius: B.radius }}
        />
        <Drum label="Hour" values={TIME_DRUM_HOURS} index={idx.hour} width={PICKER_DRUM.hourWidth} size={PICKER_DRUM.numberSize} onIndex={(i) => move("hour", i)} />
        <span data-slot="picker-num" data-centre="" className="relative z-[1] font-semibold text-primary-foreground" style={{ fontSize: PICKER_DRUM.numberSize }}>
          :
        </span>
        <Drum label="Minutes" values={TIME_DRUM_MINUTES} index={idx.minute} width={PICKER_DRUM.minuteWidth} size={PICKER_DRUM.numberSize} onIndex={(i) => move("minute", i)} />
        <Drum label="AM or PM" values={TIME_DRUM_PERIODS} index={idx.period} width={PICKER_DRUM.periodWidth} size={PICKER_DRUM.periodSize} onIndex={(i) => move("period", i)} />
      </div>
    </div>
  );
}

/** The quick chips: Pop stickers (lib/picker-css.ts); the picked one wears the band. */
export function PickerChips({ label, options, onPick }: { label: string; options: { key: string; label: string; on: boolean }[]; onPick: (key: string) => void }) {
  const C = PICKER_CHIP;
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap" style={{ gap: C.gap, margin: `0 2px ${C.below}px` }}>
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          role="radio"
          aria-checked={o.on}
          data-slot="picker-chip"
          onClick={() => {
            tick();
            onPick(o.key);
          }}
          className={cn("rounded-full border font-semibold", o.on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground")}
          style={{ padding: `${C.padV}px ${C.padH}px`, fontSize: C.textSize, lineHeight: 1.3 }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

interface DrumProps {
  label: string;
  values: readonly string[];
  index: number;
  width: number;
  size: number;
  onIndex: (index: number) => void;
}

/** One drum (mocks.js `drum`): a snapping scroller with the picked number on the band. */
export function Drum({ label, values, index, width, size, onIndex }: DrumProps) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [centre, setCentre] = React.useState(index);
  const centreRef = React.useRef(index);
  // Where keys and clicks last sent the drum, so quick presses build on each other.
  const target = React.useRef(index);
  const settleTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const onIndexRef = React.useRef(onIndex);
  onIndexRef.current = onIndex;
  // Set while the drum moves itself to a value from outside (first paint, a chip,
  // the parent), so it does not report that value back. Any input clears it.
  const rollingTo = React.useRef<number | null>(null);
  const first = React.useRef(true);

  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const top = index * ROW;
    target.current = index;
    if (first.current) {
      first.current = false;
      if (el.scrollTop !== top) {
        rollingTo.current = index;
        el.scrollTop = top;
      }
      return;
    }
    if (Math.round(el.scrollTop / ROW) === index) return;
    rollingTo.current = index;
    el.scrollTo({ top, behavior: "smooth" });
  }, [index]);

  React.useEffect(
    () => () => {
      if (settleTimer.current) clearTimeout(settleTimer.current);
    },
    [],
  );

  const onScroll = () => {
    const el = ref.current;
    if (!el) return;
    const i = Math.max(0, Math.min(values.length - 1, Math.round(el.scrollTop / ROW)));
    if (i !== centreRef.current) {
      centreRef.current = i;
      setCentre(i);
      tick();
    }
    scheduleSettle();
  };

  // Report where the drum rests. An outside roll (rollingTo) reports nothing,
  // even if a stall lands it midway; any input clears it first.
  const scheduleSettle = () => {
    if (settleTimer.current) clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(() => {
      settleTimer.current = null;
      if (drag.current) return;
      if (rollingTo.current !== null) {
        if (centreRef.current === rollingTo.current) rollingTo.current = null;
        return;
      }
      target.current = centreRef.current;
      onIndexRef.current(centreRef.current);
    }, PICKER_DRUM.settleMs);
  };
  const settleRef = React.useRef(scheduleSettle);
  settleRef.current = scheduleSettle;

  // A mouse drag for desktops (touch and wheels scroll natively). A drag that
  // moved swallows the click that follows it, or the grabbed number would roll back.
  const drag = React.useRef<{ y: number; top: number; moved: boolean } | null>(null);
  const swallowClick = React.useRef(false);
  React.useEffect(() => {
    const move = (e: PointerEvent) => {
      const el = ref.current;
      const d = drag.current;
      if (!el || !d) return;
      if (Math.abs(e.clientY - d.y) > 4) d.moved = true;
      el.scrollTop = d.top - (e.clientY - d.y);
    };
    const up = () => {
      const el = ref.current;
      const d = drag.current;
      if (!el || !d) return;
      drag.current = null;
      swallowClick.current = d.moved;
      el.style.scrollSnapType = SNAP;
      const top = Math.round(el.scrollTop / ROW) * ROW;
      // Already on a row: no scroll event will come, so settle now.
      if (Math.abs(el.scrollTop - top) < 1) settleRef.current();
      else el.scrollTo({ top, behavior: "smooth" });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, []);

  const goTo = (i: number) => {
    const to = Math.max(0, Math.min(values.length - 1, i));
    target.current = to;
    rollingTo.current = null;
    ref.current?.scrollTo({ top: to * ROW, behavior: "smooth" });
  };
  const userInput = () => {
    rollingTo.current = null;
  };

  return (
    <div
      ref={ref}
      role="spinbutton"
      aria-label={label}
      aria-valuetext={values[centre]}
      aria-valuenow={centre}
      aria-valuemin={0}
      aria-valuemax={values.length - 1}
      tabIndex={0}
      onScroll={onScroll}
      onWheel={userInput}
      onTouchStart={userInput}
      onKeyDown={(e) => {
        if (e.key === "ArrowUp") {
          e.preventDefault();
          goTo(target.current - 1);
        } else if (e.key === "ArrowDown") {
          e.preventDefault();
          goTo(target.current + 1);
        }
      }}
      onPointerDown={(e) => {
        userInput();
        swallowClick.current = false;
        if (e.pointerType !== "mouse" || e.button !== 0 || !ref.current) return;
        drag.current = { y: e.clientY, top: ref.current.scrollTop, moved: false };
        ref.current.style.scrollSnapType = "none";
      }}
      className="relative z-[1] cursor-ns-resize overflow-y-scroll rounded-[14px] outline-none [scrollbar-width:none] focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-scrollbar]:hidden"
      style={{ width, height: HEIGHT, scrollSnapType: SNAP, maskImage: MASK, WebkitMaskImage: MASK, touchAction: "pan-y" }}
    >
      <div style={{ height: ROW }} />
      {values.map((v, i) => (
        <div
          key={v}
          data-slot="picker-num"
          data-centre={i === centre ? "" : undefined}
          onClick={() => {
            if (swallowClick.current) {
              swallowClick.current = false;
              return;
            }
            goTo(i);
          }}
          className={cn("flex items-center justify-center font-semibold tabular-nums", i === centre ? "text-primary-foreground" : "text-foreground")}
          style={{
            height: ROW,
            fontSize: size,
            scrollSnapAlign: "center",
            transform: i === centre ? `scale(${PICKER_DRUM.centreScale})` : undefined,
            transition: `color ${PICKER_DRUM.colourMs}ms, transform ${PICKER_DRUM.scaleMs}ms`,
          }}
        >
          {v}
        </div>
      ))}
      <div style={{ height: ROW }} />
    </div>
  );
}
