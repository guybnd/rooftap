'use client';

// The one add button a screen's head carries: a filled "+ Add" (cynical
// review, Dec 5: Costs had a bare plus, Groceries "+ Add", Checklists "New
// checklist"). Hearth H5: it is the screen's one accent fill; M2: 44px tall.
// Phone twin: packages/ui/src/components/add-button.tsx.
import Link from 'next/link';
import { Plus } from "@/components/ui/icons";
import { cn } from '@/lib/utils';

const CLASS =
  'inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-primary px-3.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/85';

export function AddButton({
  onClick,
  href,
  label = 'Add',
  ariaLabel,
  className,
}: {
  onClick?: () => void;
  href?: string;
  label?: string;
  ariaLabel?: string;
  className?: string;
}) {
  const body = (
    <>
      <Plus className="h-4 w-4" />
      {label}
    </>
  );
  if (href) {
    return (
      <Link href={href} aria-label={ariaLabel} className={cn(CLASS, className)}>
        {body}
      </Link>
    );
  }
  return (
    <button type="button" onClick={onClick} aria-label={ariaLabel} className={cn(CLASS, className)}>
      {body}
    </button>
  );
}
