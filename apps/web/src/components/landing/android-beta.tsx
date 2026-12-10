import { cn } from "@/lib/utils";
import { LEGAL_CONTACT_EMAIL } from "./legal-page";
import { SectionHead } from "./shell";
import styles from "./landing.module.css";
import { MarginDoodles } from "./doodles";

// TEMPORARY: the Android closed test on Google Play. Link people straight to
// it with #android-beta on the front page. To remove it after the public
// release: delete this file, its use and nav link in landing-page.tsx, and
// the .betaSteps rule in landing.module.css.

/** The Google Group that the Play closed test lists. */
export const BETA_GROUP_URL = "https://groups.google.com/g/rooftap-testers";

/** The Play opt-in page for the closed test. */
export const PLAY_TEST_URL =
  "https://play.google.com/apps/testing/com.homeup.mobile";

export const ANDROID_BETA_ID = "android-beta";

const STEPS = [
  {
    title: "Join the tester group",
    text: "Open the Rooftap testers group and select Join group. Play lets only the members of this group install the beta.",
    href: BETA_GROUP_URL,
    cta: "Join the group",
  },
  {
    title: "Install it from Google Play",
    text: "On your Android phone, open the test page and select Become a tester. Then install Rooftap from Play.",
    href: PLAY_TEST_URL,
    cta: "Open the test page",
  },
] as const;

/** The front page's section on how to join the Android beta. */
export function AndroidBeta({ tint, doodles }: { tint?: string; doodles?: number } = {}) {
  return (
    <section
      id={ANDROID_BETA_ID}
      className={cn(styles.section, doodles !== undefined && styles.doodled)}
      data-tint={tint}
      aria-labelledby={`${ANDROID_BETA_ID}-title`}
    >
      {doodles !== undefined && <MarginDoodles seed={doodles} />}
      <div className={styles.wrap}>
        <SectionHead
          id={ANDROID_BETA_ID}
          title="Join the Android beta"
          lede="Rooftap is in a closed test on Google Play. Use the same Google account for both steps: the account that your phone uses for Play."
        />
        <ol className={cn(styles.hostSteps, styles.betaSteps)}>
          {STEPS.map((s, i) => (
            <li key={s.title} className={styles.hostStep}>
              <span className={styles.hostStepNum} aria-hidden="true">
                {i + 1}
              </span>
              <h3 className={styles.hostStepTitle}>{s.title}</h3>
              <p>{s.text}</p>
              <div className={styles.ctaRow}>
                <a
                  href={s.href}
                  className={styles.button}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {s.cta}
                </a>
              </div>
            </li>
          ))}
        </ol>
        <p className={styles.betaNote}>
          {`If Play says that you cannot join, wait a few minutes after you join the group and open the test page again. To tell us what breaks, email ${LEGAL_CONTACT_EMAIL}.`}
        </p>
      </div>
    </section>
  );
}
