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
 * squiggle and an arrow, in the page's colours. Decoration only.
 */
export function HeroDoodles() {
  return (
    <>
      <WideDoodles />
      <PhoneDoodles />
    </>
  );
}

/** The phone's own set, laid out for a narrow hero around the text. */
function PhoneDoodles() {
  return (
    <svg className={`${styles.doodles} ${styles.doodlesPhone}`} viewBox="0 0 390 900" preserveAspectRatio="xMidYMin meet" aria-hidden="true">
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M300 92 L340 54 L380 92" stroke="var(--pc)" strokeWidth="14" />
        <path d="M303 98 L343 60 L383 98" stroke="var(--ink)" strokeWidth="2.5" />
        <circle cx="342" cy="124" r="9" fill="var(--ac)" stroke="var(--ink)" strokeWidth="2.5" />
        <path d="M250 352 q18 -20 36 0 t36 0 t36 0" stroke="var(--pc)" strokeWidth="6" />
        <path d="M-40 560 L70 450 L180 560" stroke="var(--ac)" strokeWidth="30" opacity="0.6" />
        <path d="M-36 566 L74 456 L184 566" stroke="var(--ink)" strokeWidth="3" opacity="0.5" />
        <path d="M352 470 l16 16 M368 470 l-16 16" stroke="var(--ink)" strokeWidth="4" />
        <circle cx="330" cy="520" r="7" fill="var(--pc)" />
        <circle cx="352" cy="540" r="4" fill="var(--ink)" />
        <path d="M14 800 q18 -20 36 0 t36 0" stroke="var(--ac)" strokeWidth="7" opacity="0.8" />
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
