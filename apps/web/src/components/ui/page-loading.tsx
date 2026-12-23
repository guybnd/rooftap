"use client";

// The web twin of packages/ui page-loading.tsx: a page with nothing to draw
// yet. With a connection it is a wait. Without one the page says that nothing
// is saved here. SkeletonPage shows the same words.
import { NOT_SAVED_YET, useNothingSaved } from "@homeup/core";
import { LoadFailed } from "@/components/load-failed";
import { EmptyState } from "@/components/ui/empty-state";
import { WifiOffIcon } from "@/components/ui/icons";

export function NotSavedPage() {
  return (
    <div className="p-6" role="status">
      <EmptyState icon={WifiOffIcon} title={NOT_SAVED_YET.title} description={NOT_SAVED_YET.description} />
    </div>
  );
}

/** A page that waits for its data. `failed`: the server answers, but this read did not work, so it offers Try again. */
export function LoadingPage({ failed }: { failed?: { message: string; onRetry: () => void } | null }) {
  if (useNothingSaved()) return <NotSavedPage />;
  if (failed)
    return (
      <div className="p-6">
        <LoadFailed message={failed.message} onRetry={failed.onRetry} />
      </div>
    );
  return <div className="p-6 text-muted-foreground">Loading…</div>;
}
