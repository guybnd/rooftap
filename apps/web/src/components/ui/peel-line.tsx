'use client';

// The web twin of the phone's peel line (packages/ui/src/components/peel-line.tsx).
// Pop: a pulled row lifts its pulled side off a hatched tray, and the commands
// for that side are stamped onto the tray as the pull passes each step. The
// numbers come from core's POP_PEEL, so both platforms land a sticker at the
// same place.

import { POP_PEEL, VAPOR, popDropShadow } from '@homeup/core';
import { cn } from '@/lib/utils';

export interface PeelCommand {
  /** One word, the way the stickers in the mocks are lettered. */
  label: string;
  /** What it does. The line closes either way. */
  onPress: () => void;
  /** Which sticker colour it wears. */
  tone?: 'go' | 'cool' | 'warm' | 'stop';
}

const DAY: Record<NonNullable<PeelCommand['tone']>, string> = {
  go: '#8EF0B4',
  cool: '#9BD2FF',
  warm: '#FFE566',
  stop: '#FF7FC0',
};
const NIGHT: Record<NonNullable<PeelCommand['tone']>, string> = {
  go: VAPOR.lemon,
  cool: VAPOR.cyan,
  warm: VAPOR.lavender,
  stop: VAPOR.pink,
};
const PARTNER_NIGHT: Record<NonNullable<PeelCommand['tone']>, string> = {
  go: VAPOR.pink,
  cool: VAPOR.pink,
  warm: VAPOR.mint,
  stop: VAPOR.cyan,
};

interface Props {
  /** How far the row has been pulled, signed: positive is a pull to the right. */
  pull: number;
  commands: PeelCommand[];
  /** True when the pull is to the right, so the line sits on the left. */
  fromLeft: boolean;
  night: boolean;
  /** Taps only count once the line is open. */
  open: boolean;
  /** How wide the commands are together, so an open line can rest clear of them all. */
  onWidth?: (width: number) => void;
}

export function PeelLine({ pull, commands, fromLeft, night, open, onWidth }: Props) {
  const far = fromLeft ? pull : -pull;
  return (
    <div
      aria-hidden={!open}
      className={cn(
        'pointer-events-none absolute inset-0 overflow-hidden rounded-2xl',
        open && 'pointer-events-auto'
      )}
      style={{
        background:
          'repeating-linear-gradient(135deg, var(--pop-hatch-line) 0 1.5px, transparent 1.5px 5px), var(--pop-hatch-bg)',
      }}
    >
      <div
        ref={(el) => {
          if (el && onWidth) onWidth(el.offsetWidth);
        }}
        className={cn('absolute inset-y-0 flex items-center gap-2 px-2', fromLeft ? 'left-0 flex-row' : 'right-0 flex-row-reverse')}
      >
        {commands.map((command, at) => {
          const landed = POP_PEEL.stepPx * (at + 1) - POP_PEEL.leadPx;
          // Each sticker slaps down over the step before its own.
          const k = Math.max(0, Math.min(1, (far - landed + POP_PEEL.stepPx) / POP_PEEL.stepPx));
          const tone = command.tone ?? 'go';
          return (
            <button
              key={command.label}
              type="button"
              tabIndex={open ? 0 : -1}
              onClick={open ? command.onPress : undefined}
              className="pop-peel-sticker rounded-[10px] border-[2.5px] px-3 py-[7px] text-sm font-extrabold tracking-tight"
              style={{
                opacity: k,
                transform: `scale(${POP_PEEL.slapFromScale + (1 - POP_PEEL.slapFromScale) * k}) rotate(${(1 - k) * (fromLeft ? -6 : 6)}deg)`,
                background: night ? NIGHT[tone] : DAY[tone],
                borderColor: 'var(--pop-ink, #161616)',
                color: night ? VAPOR.ink : 'var(--pop-ink, #161616)',
                boxShadow: popDropShadow([3, 3], night ? PARTNER_NIGHT[tone] : 'var(--pop-ink, #161616)'),
              }}
            >
              {command.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
