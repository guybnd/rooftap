import styles from "./landing.module.css";

/**
 * The app icon, Chunky roof: a coral roof with an ink outline and a hard
 * shadow, and a lime dot, on a yellow tile. Drawn from
 * design/neo-brutalist/icon/icon-full.svg.
 */
export function RooftapIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <rect width="100" height="100" rx="22" fill="#f5ee22" />
      <g transform="translate(4 5)" fill="#161616" stroke="#161616">
        <path d="M24 60 L50 34 L76 60" fill="none" strokeWidth="27" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="50" cy="79" r="11.5" stroke="none" />
      </g>
      <path d="M24 60 L50 34 L76 60" fill="none" stroke="#161616" strokeWidth="27" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M24 60 L50 34 L76 60" fill="none" stroke="#ff5a6e" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="50" cy="79" r="11.5" fill="#161616" />
      <circle cx="50" cy="79" r="6.5" fill="#c4f030" />
    </svg>
  );
}

/**
 * Marker doodles behind the hero, like tags on a wall: roofs, dots, a
 * squiggle and an arrow, in the page's colours. Decoration only. Wide
 * screens get one picture behind the whole hero; a phone gets small pieces
 * that each sit in a gap of the hero (HeroGapDoodle), so none runs behind
 * the text, the tiles or the links at any width (HOUP-811).
 */
export function HeroDoodles() {
  return <WideDoodles />;
}

/** One phone doodle and the gap it fills. Each is a fixed size, never scaled with the page. */
const GAP_DOODLES = {
  /** A small roof and its dot, top right, above the title's end. */
  roof: {
    box: "0 0 90 80",
    shape: (
      <>
        <path d="M10 46 L50 8 L90 46" stroke="var(--pc)" strokeWidth="14" />
        <path d="M13 52 L53 14 L93 52" stroke="var(--ink)" strokeWidth="2.5" />
        <circle cx="52" cy="70" r="8" fill="var(--ac)" stroke="var(--ink)" strokeWidth="2.5" />
      </>
    ),
  },
  /** A squiggle in what is left of the tiles' last row: three waves, with room for the stroke. */
  squiggle: {
    box: "0 0 120 36",
    shape: <path d="M6 18 q18 -14 36 0 t36 0 t36 0" stroke="var(--pc)" strokeWidth="6" />,
  },
  /** The same squiggle with two waves, for a tight row. */
  squiggleShort: {
    box: "0 0 84 36",
    shape: <path d="M6 18 q18 -14 36 0 t36 0" stroke="var(--pc)" strokeWidth="6" />,
  },
  /** A cross and two dots beside the main button. */
  marks: {
    box: "0 0 80 70",
    shape: (
      <>
        <path d="M52 8 l16 16 M68 8 l-16 16" stroke="var(--ink)" strokeWidth="4" />
        <circle cx="30" cy="44" r="7" fill="var(--pc)" />
        <circle cx="52" cy="60" r="4" fill="var(--ink)" />
      </>
    ),
  },
  /** A wide roof low on the left and a squiggle, behind the phone. */
  behindPhone: {
    box: "0 0 200 420",
    shape: (
      <>
        <path d="M14 40 q18 -20 36 0 t36 0" stroke="var(--ac)" strokeWidth="7" opacity="0.8" />
        <path d="M-40 400 L70 290 L180 400" stroke="var(--ac)" strokeWidth="30" opacity="0.6" />
        <path d="M-36 406 L74 296 L184 406" stroke="var(--ink)" strokeWidth="3" opacity="0.5" />
      </>
    ),
  },
} as const;

/** A phone doodle in one gap of the hero. Hidden on wide screens, which have their own set. */
export function HeroGapDoodle({ at }: { at: keyof typeof GAP_DOODLES }) {
  const { box, shape } = GAP_DOODLES[at];
  return (
    <svg className={styles.gapDoodle} data-at={at} viewBox={box} preserveAspectRatio="xMinYMid meet" aria-hidden="true">
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        {shape}
      </g>
    </svg>
  );
}

/** The wide-screen set. */
function WideDoodles() {
  return (
    <svg className={`${styles.doodles} ${styles.doodlesWide}`} viewBox="0 0 1440 820" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        {/* A big roof in the bottom corner. */}
        <path d="M-80 900 L150 670 L380 900" stroke="var(--ac)" strokeWidth="46" opacity="0.6" />
        <path d="M-74 908 L156 678 L386 908" stroke="var(--ink)" strokeWidth="4" opacity="0.5" />
        {/* A small roof and its dot, top right. */}
        <path d="M1250 150 L1310 92 L1370 150" stroke="var(--pc)" strokeWidth="22" />
        <path d="M1254 158 L1314 100 L1374 158" stroke="var(--ink)" strokeWidth="3" />
        <circle cx="1310" cy="196" r="14" fill="var(--ac)" stroke="var(--ink)" strokeWidth="3" />
        {/* A squiggle under the buttons. */}
        <path d="M70 760 q40 -46 80 0 t80 0 t80 0 t80 0" stroke="var(--pc)" strokeWidth="10" opacity="0.8" />
        {/* An arrow toward the phone. */}
        <path d="M720 190 C 790 120, 880 130, 930 190" stroke="var(--ink)" strokeWidth="5" />
        <path d="M904 186 L932 194 L928 164" stroke="var(--ink)" strokeWidth="5" />
        {/* Dots and crosses. */}
        <circle cx="1180" cy="700" r="10" fill="var(--pc)" />
        <circle cx="1214" cy="726" r="6" fill="var(--ink)" />
        <circle cx="640" cy="96" r="8" fill="var(--ac)" stroke="var(--ink)" strokeWidth="3" />
        <path d="M1360 520 l26 26 M1386 520 l-26 26" stroke="var(--ink)" strokeWidth="5" />
        <path d="M600 720 l20 20 M620 720 l-20 20" stroke="var(--pc)" strokeWidth="6" />
        {/* Three strokes like a tag, bottom right. */}
        <path d="M1240 780 l120 -16 M1232 800 l140 -18 M1250 818 l96 -12" stroke="var(--ac)" strokeWidth="12" opacity="0.8" />
      </g>
    </svg>
  );
}
