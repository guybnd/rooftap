"use client";
// Pop Home's today bar (round 4 pick G, HOUP-884): one segment per item the
// count counts today, done / late / today in their own colours, and the Now
// card's item in the card's colour. Clicking a segment brings that item's
// card on top. There is no key on screen: a hold on the bar shows it for a
// moment. Numbers: core POP_TODAY_BAR. Phone twin: packages/ui today-bar.tsx.
import { useEffect, useRef, useState } from "react";
import { POP_INK, POP_TODAY_BAR, VAPOR, todayBarPlace, todayBarWords, type TodayBarSegment } from "@homeup/core";
import { stickerAttrs } from "./sticker";

export function TodayBar({
  segments,
  currentId,
  onPick,
  pickable,
  night,
}: {
  segments: readonly TodayBarSegment[];
  /** The Now card's item: its segment wears the card's colour. */
  currentId?: string | null;
  onPick?: (id: string) => void;
  /** Ids the card can show (the Now queue); other segments take no click. */
  pickable?: readonly string[];
  night: boolean;
}) {
  const B = POP_TODAY_BAR;
  const fills = night ? B.fill.night : B.fill.day;
  const ink = night ? VAPOR.ink : POP_INK;
  const [keyOn, setKeyOn] = useState(false);
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hide = useRef<ReturnType<typeof setTimeout> | null>(null);
  const held = useRef(false);
  useEffect(
    () => () => {
      if (hold.current) clearTimeout(hold.current);
      if (hide.current) clearTimeout(hide.current);
    },
    []
  );
  if (segments.length === 0) return null;
  const startHold = () => {
    held.current = false;
    if (hold.current) clearTimeout(hold.current);
    hold.current = setTimeout(() => {
      held.current = true;
      setKeyOn(true);
      if (hide.current) clearTimeout(hide.current);
      hide.current = setTimeout(() => setKeyOn(false), B.keyShowMs);
    }, B.keyHoldMs);
  };
  const endHold = () => {
    if (hold.current) clearTimeout(hold.current);
  };
  const done = segments.filter((s) => s.state === "done").length;
  const late = segments.filter((s) => s.state === "late").length;
  const last = segments.length - 1;
  return (
    <div className="relative">
      <div
        role="progressbar"
        aria-label={todayBarWords(segments, done, late)}
        aria-valuemin={0}
        aria-valuemax={segments.length}
        aria-valuenow={done}
        className="flex overflow-hidden"
        style={{ height: B.height, border: `${B.line}px solid ${ink}`, borderRadius: 999, background: night ? VAPOR.panel : "#fff" }}
        onPointerDown={startHold}
        onPointerUp={endHold}
        onPointerLeave={endHold}
        onPointerCancel={endHold}
        onContextMenu={(e) => e.preventDefault()}
      >
        {segments.map((s, i) => {
          const fill = s.id === currentId && s.state !== "done" ? fills.current : fills[s.state];
          const pick = !!onPick && s.state !== "done" && (!pickable || pickable.includes(s.id));
          const style = { flex: 1, background: fill, borderRight: i < last ? `${B.line}px solid ${ink}` : undefined };
          return pick ? (
            <button
              key={s.id}
              type="button"
              tabIndex={-1}
              aria-hidden
              className="block h-full cursor-pointer"
              style={style}
              onClick={() => {
                if (held.current) return;
                onPick?.(s.id);
              }}
            />
          ) : (
            <span key={s.id} aria-hidden className="block h-full" style={style} />
          );
        })}
      </div>
      {keyOn && (
        <div
          aria-live="polite"
          {...stickerAttrs(
            { drop: B.key.drop },
            "absolute left-0 z-10 flex items-center font-semibold",
            {
              top: B.height + B.key.gap,
              gap: 12,
              padding: `${B.key.pad.y}px ${B.key.pad.x}px`,
              borderRadius: B.key.radius,
              border: `${B.key.line}px solid ${ink}`,
              background: night ? VAPOR.panel : "#fff",
              fontSize: B.key.px,
              color: night ? VAPOR.sub : "#555",
            }
          )}
        >
          {([
            [fills.done, "done"],
            [fills.late, "late"],
            [fills.today, "today"],
            ...(currentId ? [[fills.current, "this card"]] : []),
          ] as [string, string][]).map(([fill, label]) => (
            <span key={label} className="flex items-center" style={{ gap: 4 }}>
              <i
                className="inline-block"
                style={{ width: B.key.swatch.w, height: B.key.swatch.h, border: `${B.key.swatch.line}px solid ${ink}`, borderRadius: B.key.swatch.radius, background: fill }}
              />
              {label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** The row under Home's card (round 4 G): Back, where the card is ("3 of 8 left"), Next card. Phone twin: packages/ui today-bar.tsx. */
export function NowCardNav({ index, count, doneToday, onBack, onNext, night }: { index: number; count: number; /** Finished today: with nothing left the row says "All done today". */ doneToday?: number; onBack: () => void; onNext: () => void; night: boolean }) {
  const N = POP_TODAY_BAR.nav;
  const many = count > 1;
  const ink = night ? VAPOR.text : POP_INK;
  const button = (label: string, onClick: () => void) => (
    <button
      type="button"
      onClick={onClick}
      disabled={!many}
      className="cursor-pointer px-0.5 py-1 font-semibold underline disabled:invisible"
      style={{ fontSize: N.px, color: ink }}
    >
      {label}
    </button>
  );
  return (
    <div className="flex items-center justify-between" style={{ marginTop: N.gap }}>
      {button("Back", onBack)}
      <span className="font-semibold tabular-nums" aria-live="polite" style={{ fontSize: N.px, color: night ? VAPOR.sub : N.ink }}>
        {todayBarPlace(index, count, doneToday)}
      </span>
      {button("Next card", onNext)}
    </div>
  );
}
