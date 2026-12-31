// A short number field at the end of a sheet's row, with its unit after it:
// "30 min", "5.2 km", "46 g". Phone twin: packages/ui components/unit-field.tsx.
import type { ReactNode } from 'react';

export function UnitField({ unit, children }: { unit: string; children: ReactNode }) {
  return (
    <span className="flex items-center gap-2">
      <span className="w-20">{children}</span>
      <span className="min-w-7 text-sm text-muted-foreground">{unit}</span>
    </span>
  );
}
