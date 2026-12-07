"use client";

import { Fragment, useEffect, useRef, type MouseEvent } from "react";
import { sectionHue } from "@homeup/core";
import { cn } from "@/lib/utils";
import { AndroidBeta, ANDROID_BETA_ID } from "./android-beta";
import { HeroDoodles, RooftapIcon } from "./brand";
import { SectionTile } from "./cards";
import { APK_URL, COMPARE, HERO_FACTS, HERO_TILES, HOUSEHOLD_FAQ, WEB_APP_URL } from "./content";
import { HeroPhone } from "./hero-phone";
import { ModuleMap } from "./module-map";
import { Faq, LandingShell, SectionHead } from "./shell";
import styles from "./landing.module.css";
import { ASSISTANT_STORY, CHAIN_STORIES, HOUSEHOLD_STORIES } from "./stories";
import { StoryPlayer, storyAnchor } from "./story-player";


/** Closes the Tiles menu once a tile is picked. */
function closeMenuOnPick(e: MouseEvent<HTMLDetailsElement>) {
  if ((e.target as Element).closest("a")) e.currentTarget.open = false;
}

/** The top bar's Tiles menu: a jump to each tile's story. */
function TilesMenu({ tilesHref }: { tilesHref: string }) {
  // A tap anywhere outside the open menu closes it.
  const menuRef = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: PointerEvent) => {
      const menu = menuRef.current;
      if (menu?.open && !menu.contains(e.target as Node)) menu.open = false;
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);
  return (
    <details ref={menuRef} className={styles.navMenu} onClick={closeMenuOnPick}>
      <summary className={styles.navLink}>Tiles</summary>
      <div className={styles.navMenuList}>
        {HOUSEHOLD_STORIES.map((story) => (
          <a key={story.id} href={`${tilesHref}#${storyAnchor(story)}`}>
            <SectionTile sectionId={story.room} small />
            {story.name}
          </a>
        ))}
      </div>
    </details>
  );
}

/**
 * The public front page, for households. Running a server (Docker, the
 * stack, the Assistant's setup, MCP, the licence) is on the self-host page
 * (self-host-page.tsx), which this page links to.
 */
export function LandingPage({
  signInHref = "/login",
  privacyHref = "/privacy",
  selfHostHref = "/self-host",
  tilesHref = "/tiles",
  termsHref = null,
  demoHref = null,
}: {
  /** The page with every tile's story, the layouts and the E-Ink wall. */
  tilesHref?: string;
  signInHref?: string | null;
  privacyHref?: string;
  /** The hosted service's Terms. The static site has none, so it leaves this out. */
  termsHref?: string | null;
  /** The page for people who run their own server. */
  selfHostHref?: string;
  /** The live demo's address. Only the static site builds the demo. */
  demoHref?: string | null;
}) {
  return (
    <LandingShell
      signInHref={signInHref}
      navStart={<TilesMenu tilesHref={tilesHref} />}
      nav={[
        { label: "Assistant", href: `${tilesHref}#${storyAnchor(ASSISTANT_STORY)}` },
        { label: "Price", href: "#price" },
        { label: "FAQ", href: "#faq" },
        { label: "Self-host", href: selfHostHref },
        { label: "Android beta", href: `#${ANDROID_BETA_ID}` },
      ]}
      footerLinks={[
        { label: "Tiles", href: tilesHref },
        { label: "Price", href: "#price" },
        { label: "FAQ", href: "#faq" },
        { label: "Run your own server", href: selfHostHref },
        { label: "Privacy", href: privacyHref },
        ...(termsHref ? [{ label: "Terms", href: termsHref }] : []),
      ]}
      footerLine="One shared app for everyone under your roof."
    >
      <section id="top" className={styles.hero} aria-labelledby="hero-title">
        <HeroDoodles />
        <div className={cn(styles.wrap, styles.heroInner)}>
          <div className={styles.heroText}>
            <RooftapIcon className={styles.heroIcon} />
            <h1 id="hero-title" className={cn(styles.display, styles.heroTitle)}>
              Everything under <span className={cn(styles.mark, styles.markHero)}>one roof</span>.
            </h1>
            <p className={styles.sectionLede}>Share it with the people you live with. Turn on the tiles you need.</p>
            {/* The tiles roll past in one row, so the live demo still fits on
                a phone. The second copy makes the loop seamless. */}
            <div className={styles.heroTicker}>
              {[false, true].map((copy) => (
                <ul key={String(copy)} className={styles.heroChips} aria-label={copy ? undefined : "Tiles"} aria-hidden={copy || undefined}>
                  {HERO_TILES.map(([label, section]) => (
                    <li key={label} data-hue={sectionHue(section)}>
                      <SectionTile sectionId={section} small />
                      {label}
                    </li>
                  ))}
                </ul>
              ))}
            </div>
            <div className={styles.heroCtas}>
              <div className={cn(styles.heroCtaMain, styles.ctaOne)}>
                <a href={WEB_APP_URL} className={styles.button}>
                  Use the app
                </a>
              </div>
              <div className={styles.heroCtaMore}>
                <a href={APK_URL} className={styles.heroCtaLink}>
                  Android app
                </a>
                <a href={selfHostHref} className={styles.heroCtaLink}>
                  Run it on your own server
                </a>
              </div>
            </div>
            <p className={cn(styles.heroFacts, styles.heroMore)}>
              {HERO_FACTS.map((line) => (
                <span key={line.join()} className={styles.heroFactsLine}>
                  {line.map((fact, i) => (
                    <Fragment key={fact}>
                      {i > 0 && " "}
                      <span>{i < line.length - 1 ? `${fact} ·` : fact}</span>
                    </Fragment>
                  ))}
                </span>
              ))}
            </p>
          </div>
          <HeroPhone demoHref={demoHref} />
        </div>
      </section>

      <section id="fits" className={styles.section} aria-labelledby="fits-title">
        <div className={styles.wrap}>
          <SectionHead
            id="fits"
            title="One thing you do updates the rest"
            lede="Plan to buy a TV and you get a to-do and a line in the budget. Finish a shopping trip and its total goes to Costs. You do not update each tile by hand. Hover or tap a line to see what it does."
          />
        </div>
        {/* The map takes more of a wide screen than the text above it. */}
        <div className={cn(styles.wrap, styles.wrapWide)}>
          <ModuleMap />
        </div>
      </section>

      {/* Three chains, start to end (Guy's pick q6 B, Dec 5). Every tile's
          own story is on the Tiles page. */}
      <div id="stories">
        <StoryPlayer stories={CHAIN_STORIES} eager />
      </div>
      <section className={styles.section} aria-label="Every tile">
        <div className={cn(styles.wrap, styles.tilesLink)}>
          <a href={tilesHref} className={styles.buttonAlt}>
            See what each tile does
          </a>
        </div>
      </section>

      <section id="compare" className={styles.section} aria-labelledby="compare-title">
        <div className={styles.wrap}>
          <SectionHead id="compare" title="One app, not twelve" />
          <div className={styles.compareWrap}>
            <table className={styles.compare}>
              <thead>
                <tr>
                  <th scope="col">Job</th>
                  <th scope="col">Usually</th>
                  <th scope="col">In Rooftap</th>
                </tr>
              </thead>
              <tbody>
                {COMPARE.map(([job, separate, homeup, section]) => (
                  <tr key={job}>
                    <th scope="row">
                      <span className={styles.compareJob}>
                        <SectionTile sectionId={section} small />
                        {job}
                      </span>
                    </th>
                    <td>{separate}</td>
                    <td>{homeup}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section id="price" className={styles.section} aria-labelledby="price-title">
        <div className={styles.wrap}>
          <SectionHead
            id="price"
            title="The app is free"
            lede="Every tile is free on the hosted app, and what is free now stays free. A Plus plan will add extra document storage and Assistant credits, because these cost us money to run. Plus is not on sale yet. Bring your own AI key, or run your own server, and all of it is free."
          />
          <div className={cn(styles.heroCtaMain, styles.ctaOne)}>
            <a href={WEB_APP_URL} className={styles.button}>
              Use the app
            </a>
          </div>
        </div>
      </section>

      <section id="faq" className={styles.section} aria-labelledby="faq-title">
        <div className={styles.wrap}>
          <SectionHead id="faq" title="Questions" />
          <Faq items={HOUSEHOLD_FAQ} />
        </div>
      </section>

      {/* Temporary, until the Play release (android-beta.tsx). Last, so the
          page colours of the sections above stay the same. */}
      <AndroidBeta />
    </LandingShell>
  );
}
