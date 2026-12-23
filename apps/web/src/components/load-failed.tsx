import { Button } from "@/components/ui/button";

/** A load that failed (offline, timed out): why, and Try again. */
export function LoadFailed({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-border/60 bg-card px-4 py-3">
      {/* A span: the looks draw a card's first <p> as its title. */}
      <span className="min-w-0 flex-1 text-sm text-muted-foreground">{message}</span>
      <Button variant="outline" className="h-11" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
