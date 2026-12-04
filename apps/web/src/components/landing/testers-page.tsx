import Link from "next/link";
import { cn } from "@/lib/utils";
import { LEGAL_CONTACT_EMAIL } from "./legal-page";
import styles from "./landing.module.css";

// The public page that the "become a tester" QR code opens. Testers join a
// Google Group; the Play closed test track lists that group, so every member
// can install the test build. ROOFTAP_TESTER_GROUP_URL overrides the group.
export const TESTER_GROUP_URL = process.env.ROOFTAP_TESTER_GROUP_URL || "https://groups.google.com/g/rooftap-testers";

export function TestersPage() {
  return (
    <div className={cn(styles.page, "dark")} data-theme="ember-night" data-hue="coral">
      <header className={styles.nav}>
        <div className={cn(styles.wrap, styles.navInner)}>
          <Link href="/" className={styles.wordmark}>
            Rooftap
          </Link>
        </div>
      </header>
      <main className={cn(styles.section, styles.legal)}>
        <div className={styles.wrap}>
          <div className={styles.sectionHead}>
            <h1 className={cn(styles.display, styles.sectionTitle)}>Test Rooftap on Android</h1>
            <p className={styles.sectionLede}>
              Rooftap is in a closed test on Google Play. Before an app can go public, Google needs 12 people to keep it installed for 14
              days.
            </p>
          </div>
          <section className={styles.legalSection}>
            <h2>1. Join the tester group</h2>
            <p>Join with the Google account that your Android phone uses. Play only lets that account install the test.</p>
            <div className={styles.ctaRow}>
              <a className={styles.button} href={TESTER_GROUP_URL}>
                Join the tester group
              </a>
            </div>
          </section>
          <section className={styles.legalSection}>
            <h2>2. Install it from Google Play</h2>
            <p>When the test opens, the group gets an email with the Play link. Install Rooftap from it, and keep it on your phone for 14 days.</p>
          </section>
          <section className={styles.legalSection}>
            <h2>3. Tell us what breaks</h2>
            <p>{`Email ${LEGAL_CONTACT_EMAIL}, or ask the Assistant in the app to send feedback.`}</p>
          </section>
          <section className={styles.legalSection}>
            <h2>On an iPhone</h2>
            <p>There is no iPhone app yet. Open this site in Safari, sign in, and add it to your Home Screen.</p>
          </section>
        </div>
      </main>
    </div>
  );
}
