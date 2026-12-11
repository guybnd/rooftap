"use client";

import { Fragment, useEffect, useRef, type MouseEvent } from "react";
import { sectionHue } from "@homeup/core";
import { cn } from "@/lib/utils";
import { AndroidBeta, ANDROID_BETA_ID } from "./android-beta";
import { HeroDoodles, HeroGapDoodle, RooftapIcon } from "./brand";
import { MarginDoodles } from "./doodles";
import { SectionTile } from "./cards";
import { APK_URL, COMPARE, HERO_FACTS, HERO_TILES, HOUSEHOLD_FAQ, WEB_APP_URL } from "./content";
import { HeroPhone } from "./hero-phone";
import { ModuleMap } from "./module-map";
import { Faq, LandingShell, SectionHead } from "./shell";
import styles from "./landing.module.css";
import { ASSISTANT_STORY, CHAIN_STORIES, HOUSEHOLD_STORIES, TOGETHER_STORIES } from "./stories";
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
/** How many tiles the hero names before "and N more". */
const HERO_CHIPS = 5;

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
            <HeroGapDoodle at="roof" />
            <RooftapIcon className={styles.heroIcon} />
            <h1 id="hero-title" className={cn(styles.display, styles.heroTitle)}>
              Everything under <span className={cn(styles.mark, styles.markHero)}>one roof</span>.
            </h1>
            <p className={styles.sectionLede}>Share it with the people you live with. Turn on the tiles you need.</p>
            {/* Five tiles and how many more, still, so the live demo still fits on a phone. */}
            <ul className={cn(styles.heroChips, styles.heroChipsShort)} aria-label="Tiles">
              {HERO_TILES.slice(0, HERO_CHIPS).map(([label, section]) => (
                <li key={label} data-hue={sectionHue(section)}>
                  <SectionTile sectionId={section} small />
                  {label}
                </li>
              ))}
              <li className={styles.heroChipMore}>and {HERO_TILES.length - HERO_CHIPS} more</li>
              <li className={styles.heroChipGap} aria-hidden="true">
                <HeroGapDoodle at="squiggle" />
                <HeroGapDoodle at="squiggleShort" />
              </li>
            </ul>
            <div className={styles.heroCtas}>
              <div className={cn(styles.heroCtaMain, styles.ctaOne)}>
                <a href={WEB_APP_URL} className={styles.button}>
                  Use the app
                </a>
                <HeroGapDoodle at="marks" />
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
          <HeroGapDoodle at="behindPhone" />
          <HeroPhone demoHref={demoHref} />
        </div>
      </section>

      <section id="fits" className={cn(styles.section, styles.doodled)} aria-labelledby="fits-title">
        <MarginDoodles seed={0} />
        <div className={styles.wrap}>
          <SectionHead
            id="fits"
            title="One thing you do updates the rest"
            lede="Plan to buy a TV and you get a to-do and a line in the budget. Finish a shopping trip and its total goes to Costs. You do not update each tile by hand."
          />
        </div>
        {/* The map takes more of a wide screen than the text above it. */}
        <div className={cn(styles.wrap, styles.wrapWide)}>
          <ModuleMap />
        </div>
      </section>

      {/* Doodles run down every section's margins (seed = place on the page,
          so sides alternate); the run itself is covered by its sticky stage,
          which carries its own pair. */}
      {/* The use cases, start to end (Guy's picks, Dec 5 and Dec 10). Every
          tile's own story is on the Tiles page, linked under the table. */}
      <div id="stories">
        <StoryPlayer stories={CHAIN_STORIES} eager doodles />
      </div>
      {/* Work together (HOUP-877, Guy's pick A, Dec 11): what people in one
          house do with each other, after the use cases. */}
      <section id="together" className={cn(styles.section, styles.doodled)} data-tint="tasks" aria-labelledby="together-title">
        <MarginDoodles seed={1} />
        <div className={styles.wrap}>
          <SectionHead
            id="together"
            title="Work together"
            lede="Everyone under the roof uses the same app. Put people on a to-do, ask them something in a comment, and keep some things to yourself."
          />
        </div>
      </section>
      <div id="together-stories">
        <StoryPlayer stories={TOGETHER_STORIES} doodles />
      </div>
      <section id="compare" className={cn(styles.section, styles.compareSection, styles.doodled)} data-tint="home" aria-labelledby="compare-title">
        <MarginDoodles seed={2} />
        <div className={styles.wrap}>
          <SectionHead id="compare" title="One app, not twelve">
            <p className={styles.compareTilesLink}>
              <a href={tilesHref}>See what each tile does</a>
            </p>
          </SectionHead>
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

      <section id="price" className={cn(styles.section, styles.doodled)} data-tint="tasks" aria-labelledby="price-title">
        <MarginDoodles seed={3} />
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

      <section id="faq" className={cn(styles.section, styles.doodled)} data-tint="groceries" aria-labelledby="faq-title">
        <MarginDoodles seed={4} />
        <div className={styles.wrap}>
          <SectionHead id="faq" title="Questions" />
          <Faq items={HOUSEHOLD_FAQ} />
        </div>
      </section>

      {/* Temporary, until the Play release (android-beta.tsx). Last, so the
          page colours of the sections above stay the same. */}
      <AndroidBeta tint="costs" doodles={5} />
    </LandingShell>
  );
}
