"use client";

import { useSiteLook } from "./site-look-context";
import { cn } from "@/lib/utils";
import { EINK_FACTS, LAYOUT_FACTS, WEB_APP_URL } from "./content";
import { DESKTOP_ALT, EINK_ALT, EINK_H, EINK_W, SCREEN_ALT, desktopScreenSrc, einkScreenSrc, screenSrc } from "./screens";
import { LandingShell, SectionHead } from "./shell";
import styles from "./landing.module.css";
import { HOUSEHOLD_STORIES } from "./stories";
import { StoryPlayer } from "./story-player";

/**
 * Every tile's own story, then the layouts and the E-Ink wall. The front page
 * keeps three chains and links here (Guy's pick q6 B, Dec 5), so a visitor
 * reads the reason first and the per-tile detail one click away.
 */
export function TilesPage({
  signInHref = "/login",
  homeHref = "/",
  privacyHref = "/privacy",
  selfHostHref = "/self-host",
}: {
  signInHref?: string | null;
  /** The household page. */
  homeHref?: string;
  privacyHref?: string;
  selfHostHref?: string;
}) {
  const look = useSiteLook();
  return (
    <LandingShell
      signInHref={signInHref}
      nav={[
        { label: "Layouts", href: "#layouts" },
        { label: "E-Ink", href: "#e-ink" },
        { label: "For households", href: homeHref },
        { label: "Self-host", href: selfHostHref },
      ]}
      footerLinks={[
        { label: "For households", href: homeHref },
        { label: "Run your own server", href: selfHostHref },
        { label: "Privacy", href: privacyHref },
      ]}
      footerLine="One shared app for everyone under your roof."
    >
      <section id="top" className={styles.section} aria-labelledby="tiles-title">
        <div className={styles.wrap}>
          <SectionHead
            id="tiles"
            title="What each tile does"
            lede={
              <>
                Turn on the tiles your home needs. Each one below shows the real app. <a href={WEB_APP_URL}>Use the app</a>.
              </>
            }
          />
        </div>
      </section>

      <div id="modules">
        <StoryPlayer stories={HOUSEHOLD_STORIES} eager />
      </div>

      <section id="layouts" className={styles.section} aria-labelledby="layouts-title">
        <div className={styles.wrap}>
          <SectionHead id="layouts" title="One app, laid out for the screen" lede="The same household and the same data on every phone in the house and on the computer. The layout changes with the width of the screen." />
          <div className={styles.layouts}>
            <div className={styles.layoutsShots}>
              <div className={styles.browser}>
                <div className={styles.browserBar} aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </div>
                <div className={styles.browserScreen}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={desktopScreenSrc("home", look)} alt={DESKTOP_ALT.home} width={1440} height={900} loading="lazy" decoding="async" className={cn(styles.frame, styles.frameOn)} />
                </div>
              </div>
              <div className={cn(styles.phone, styles.layoutsPhone)}>
                <div className={styles.phoneScreen}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={screenSrc("home", look)} alt={SCREEN_ALT.home} width={390} height={844} loading="lazy" decoding="async" className={cn(styles.frame, styles.frameOn)} />
                </div>
              </div>
            </div>
            <ul className={styles.layoutsList}>
              {LAYOUT_FACTS.map((f) => (
                <li key={f.title}>
                  <b>{f.title}.</b> {f.text}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section id="e-ink" className={styles.section} aria-labelledby="e-ink-title">
        <div className={styles.wrap}>
          <div className={styles.einkFrame}>
            <div className={styles.einkMat}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={einkScreenSrc("home")} alt={EINK_ALT} width={EINK_W} height={EINK_H} loading="lazy" decoding="async" />
            </div>
          </div>
          <div className={styles.einkCopy}>
            <SectionHead id="e-ink" title="Leave it on the wall" lede="Put Rooftap on an e-paper tablet or frame by the door. The household's day stays on screen, sharp and still." />
            <ul className={styles.layoutsList}>
              {EINK_FACTS.map((f) => (
                <li key={f.title}>
                  <b>{f.title}.</b> {f.text}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

    </LandingShell>
  );
}
