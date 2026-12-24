"use client";

import { Button } from "@/components/ui/button";

/** Under the first cards of a set at the top of Documents: the rest, one click away. Nothing when they all show. */
export function ShowAll({ total, what, onClick }: { total: number; what: string; onClick: () => void }) {
  if (total === 0) return null;
  return (
    <div className="mt-2 flex justify-center">
      <Button variant="outline" size="sm" onClick={onClick} aria-label={`Show all ${total} ${what}`}>
        Show all {total}
      </Button>
    </div>
  );
}
