import type { Metadata } from "next";
import { TestersPage } from "@/components/landing/testers-page";

export const metadata: Metadata = {
  title: "Test Rooftap · Rooftap",
  description: "Join the Rooftap closed test on Google Play.",
};

// Reads ROOFTAP_TESTER_GROUP_URL at request time.
export const dynamic = "force-dynamic";

export default function Testers() {
  return <TestersPage />;
}
