"use client";

// The web twin of packages/ui page-loading.tsx: a page with nothing to draw
// yet. With a connection it is a wait. Without one the page says that nothing
// is saved here. SkeletonPage shows the same words.
import { NOT_SAVED_YET, useNothingSaved } from "@homeup/core";
import { EmptyState } from "@/components/ui/empty-state";
import { WifiOffIcon } from "@/components/ui/icons";

export function NotSavedPage() {
  return (
    <div className="p-6" role="status">
      <EmptyState icon={WifiOffIcon} title={NOT_SAVED_YET.title} description={NOT_SAVED_YET.description} />
    </div>
  );
}

/** A page that waits for its data. */
export function LoadingPage() {
  if (useNothingSaved()) return <NotSavedPage />;
  return <div className="p-6 text-muted-foreground">Loading…</div>;
}
