'use client';

// The web twin of the phone's peel (packages/ui/src/components/peel-line.tsx
// and swipe-actions.tsx), a port of the mock (30-phone.js swipeOpen, peelSet,
// cmdPut, cmdShow, cmdsSet, stampCmd). Numbers and the fold's shape come from
// core (POP_PEEL_FOLD, popPeelFoldAt, popPeelLip), so both platforms fold the
// same way. The browser draws the fold as the mock does: a clip-path on the
// sticker, and the folded strip as an SVG polygon over it.

import type { ReactNode } from 'react';
import { POP_LIFT, POP_MOVE_CORNERS, POP_PEEL_FOLD, VAPOR } from '@homeup/core';

// The command's hand-cut corners: each one a little oval (the next corner's radius across).
const CMD_C = POP_MOVE_CORNERS.cmd;
const CMD_CORNERS = `${CMD_C.map((r) => `${r}px`).join(' ')} / ${[1, 2, 3, 0].map((i) => `${CMD_C[i]}px`).join(' ')}`;

export interface PeelCommand {
  /** One word, the way the stickers in the mocks are lettered. */
  label: string;
  /** What it does. The line closes either way. */
  onPress: () => void;
  /** Which of the picked move stickers it is: it sets the colour. Done is stamped when chosen. */
  kind?: keyof typeof POP_LIFT.actFill;
  /** The mark before the word. */
  icon?: ReactNode;
}

const P = POP_PEEL_FOLD;

/** A spring the mock's way (10-engine.js K.spring): k and c from a response and a damping. */
export class PeelSpring {
  x: number;
  v = 0;
  to: number;
  k = 0;
  c = 0;
  moving = false;
  done: ((finished: boolean) => void) | null = null;
  constructor(x = 0) {
    this.x = x;
    this.to = x;
  }
  go(to: number, spring: { response: number; damping: number }, v0 = 0, done?: (finished: boolean) => void) {
    const w = (2 * Math.PI) / spring.response;
    this.k = w * w;
    this.c = 2 * spring.damping * w;
    this.to = to;
    this.v = v0;
    const was = this.done;
    this.done = done ?? null;
    this.moving = true;
    was?.(false);
  }
  set(x: number) {
    const was = this.done;
    this.done = null;
    this.x = x;
    this.to = x;
    this.v = 0;
    this.moving = false;
    was?.(false);
  }
  /** One frame of `dt` ms. True while it still moves. */
  step(dt: number): boolean {
    if (!this.moving) return false;
    const n = Math.max(1, Math.ceil(dt / 2));
    const h = dt / 1000 / n;
    for (let i = 0; i < n; i++) {
      this.v += (-this.k * (this.x - this.to) - this.c * this.v) * h;
      this.x += this.v * h;
    }
    if (Math.abs(this.x - this.to) < 0.0008 * Math.max(1, Math.abs(this.to)) && Math.abs(this.v) < 0.02 * Math.max(1, Math.abs(this.to))) {
      this.x = this.to;
      this.v = 0;
      this.moving = false;
      const d = this.done;
      this.done = null;
      d?.(true);
    }
    return this.moving;
  }
}

/** One command's moves: landed (`t`), armed (`a`), and its stamp when chosen. */
export interface PeelCommandMove {
  t: PeelSpring;
  a: PeelSpring;
  on: boolean;
  /** The stamp: ms since it started, the hop to the middle, and where it started from. */
  stamp: { ms: number; hop: PeelSpring; s0: number; r0: number } | null;
}

/** Which commands show for a fold: each lands `landPx` past its edge and leaves within `leavePx` of it. */
export function peelShownWeb(fold: number, edges: readonly number[], was: number): number {
  let mask = 0;
  for (let i = 0; i < edges.length; i++) {
    const on = (was >> i) & 1;
    if (fold >= edges[i] + (on ? P.leavePx : P.landPx)) mask |= 1 << i;
  }
  return mask;
}

/** The mock's stampCmd: scale and turn at `ms` into the stamp. */
function stampAt(ms: number, s0: number, r0: number): { s: number; r: number; sh: number } {
  if (ms >= P.stampMs) {
    const q = Math.min(1, (ms - P.stampMs) / P.stampSettleMs);
    const k2 = 1 - (1 - q) * (1 - q);
    const s = k2 < 0.55 ? P.stampDown + (P.stampOver - P.stampDown) * (k2 / 0.55) : P.stampOver + (1 - P.stampOver) * ((k2 - 0.55) / 0.45);
    return { s, r: P.stampTiltDeg, sh: k2 };
  }
  const t = ms / P.stampMs;
  const k = t / P.stampUpAt;
  const d = (t - P.stampUpAt) / (1 - P.stampUpAt);
  const s = t < P.stampUpAt ? s0 + (P.stampUp - s0) * (1 - (1 - k) * (1 - k)) : P.stampUp + (P.stampDown - P.stampUp) * d * d;
  return { s, r: r0 + (P.stampTiltDeg - r0) * t, sh: t < P.stampUpAt ? 1 + 1.4 * k : 2.4 * (1 - d) };
}

/** The place a peeled row shows: outlined and hatched, under the sticker. */
export function PeelTray({ night }: { night: boolean }) {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0"
      style={{
        border: '2.5px solid var(--pop-ink, #161616)',
        borderRadius: P.cornerPx,
        background: night
          ? `repeating-linear-gradient(135deg, rgba(234,220,255,.24) 0, rgba(234,220,255,.24) 1.5px, transparent 1.5px, transparent 6px), ${VAPOR.panel}`
          : 'repeating-linear-gradient(135deg, rgba(22,22,22,.26) 0, rgba(22,22,22,.26) 1.5px, transparent 1.5px, transparent 6px), #fff',
      }}
    />
  );
}

interface Props {
  commands: PeelCommand[];
  moves: PeelCommandMove[];
  /** True when the pull is to the right, so the line sits on the left. */
  fromLeft: boolean;
  night: boolean;
  /** Taps only count once the line is open. */
  open: boolean;
  onChoose: (at: number) => void;
  /** Each command's box, measured, from the tray's left. */
  onBox: (at: number, x: number, width: number) => void;
}

/**
 * The commands, on the tray under the sticker as the mock has them: the sticker covers them as it
 * goes back down. The sticker's clip-path also clips its hit area, so a tap on the uncovered part
 * of the tray reaches them.
 */
export function PeelLine({ commands, moves, fromLeft, night, open, onChoose, onBox }: Props) {
  return (
    <div
      className="pointer-events-none absolute inset-0 z-[5] flex items-center"
      style={{ flexDirection: fromLeft ? 'row' : 'row-reverse', gap: P.cmdGapPx, padding: '0 11.5px 3px' }}
    >
      {commands.map((command, at) => {
        const m = moves[at];
        const kind = command.kind ?? (at === 0 ? 'done' : 'more');
        const fill = POP_LIFT.actFill[kind];
        const rot = P.cmdTiltDeg[at % P.cmdTiltDeg.length];
        const t = m?.t.x ?? 0;
        const a = m?.a.x ?? 0;
        let opacity = Math.min(1, Math.max(0, t * 3));
        let scale = (P.cmdFromScale + (1 - P.cmdFromScale) * t) * (1 + P.armGrow * a);
        let turn = rot * 3 + (rot * 0.35 - rot * 3) * t + (P.armTiltDeg - rot * 0.35) * a;
        let sh = Math.min(1.25, Math.max(0, t));
        let dx = 0;
        if (m?.stamp) {
          const st = stampAt(m.stamp.ms, m.stamp.s0, m.stamp.r0);
          opacity = 1;
          scale = st.s;
          turn = st.r;
          sh = st.sh;
          dx = m.stamp.hop.x;
        }
        const ink = 'var(--pop-ink, #161616)';
        return (
          <button
            key={command.label}
            type="button"
            tabIndex={open ? 0 : -1}
            aria-hidden={!open}
            onClick={open ? () => onChoose(at) : undefined}
            ref={(el) => {
              if (el) onBox(at, el.offsetLeft, el.offsetWidth);
            }}
            className="inline-flex flex-none items-center gap-[5px] whitespace-nowrap"
            style={{
              pointerEvents: open ? 'auto' : 'none',
              height: P.cmdHeightPx,
              padding: '0 10px 0 8px',
              background: night ? fill.night : fill.day,
              color: night ? VAPOR.ink : ink,
              border: `2.5px solid ${ink}`,
              borderRadius: CMD_CORNERS,
              boxShadow: `${P.cmdDrop[0] * sh}px ${P.cmdDrop[1] * sh}px 0 0 ${night ? fill.nightDrop : ink}`,
              fontFamily: 'var(--font-pop), var(--font-sans)',
              fontWeight: 400,
              fontSize: 12,
              lineHeight: 1,
              opacity,
              transform: `translateX(${dx.toFixed(2)}px) rotate(${turn.toFixed(2)}deg) scale(${scale.toFixed(4)})`,
              transformOrigin: at === 0 ? (fromLeft ? '18% 55%' : '82% 55%') : 'center',
              zIndex: m?.stamp ? 2 : undefined,
            }}
          >
            {command.icon}
            {command.label}
          </button>
        );
      })}
    </div>
  );
}
