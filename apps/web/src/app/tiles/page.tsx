import type { Metadata } from "next";
import { TilesPage } from "@/components/landing/tiles-page";

// Every tile's story, which the household landing page links to. Public, like /self-host.
const DESCRIPTION =
  "What each Rooftap tile does: Home, Groceries, Calendar, Recipes, Costs, Documents, Checklists, Occasions, Rewards, the Assistant and more, played on the real app.";

export const metadata: Metadata = {
  title: "Tiles · Rooftap",
  description: DESCRIPTION,
  openGraph: { type: "website", siteName: "Rooftap", title: "What each Rooftap tile does", description: DESCRIPTION, images: [{ url: "/landing/og-pop.png", width: 1200, height: 630 }] },
};

export default function Tiles() {
  return <TilesPage />;
}
