import { cn } from "@/lib/utils";
import styles from "./landing.module.css";
import { SITE_MARKER_VARS } from "./marker";

// The shared layout of the public legal pages (Privacy, Terms).

export type LegalSections = ReadonlyArray<[title: string, paragraphs: readonly string[]]>;

/** Where people send privacy requests and questions about the Terms. */
export const LEGAL_CONTACT_EMAIL = "rooftap.dev@gmail.com";

/** Who publishes the app. Keep it the same as the developer name on Google Play. */
export const LEGAL_PUBLISHER = "Rooftap Home";

export function LegalPage({ title, lede, sections, homeHref = "/" }: { title: string; lede: string; sections: LegalSections; homeHref?: string }) {
  return (
    <div className={styles.page} data-theme="ember" data-hue="coral" style={SITE_MARKER_VARS}>
      <header className={styles.nav}>
        <div className={cn(styles.wrap, styles.navInner)}>
          <a href={homeHref} className={styles.wordmark}>
            Rooftap
          </a>
        </div>
      </header>
      <main className={cn(styles.section, styles.legal)}>
        <div className={styles.wrap}>
          <div className={styles.sectionHead}>
            <h1 className={cn(styles.display, styles.sectionTitle)}>{title}</h1>
            <p className={styles.sectionLede}>{lede}</p>
          </div>
          {sections.map(([heading, paragraphs]) => (
            <section key={heading} className={styles.legalSection}>
              <h2>{heading}</h2>
              {paragraphs.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}
