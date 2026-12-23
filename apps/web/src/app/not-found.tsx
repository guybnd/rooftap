import Link from "next/link";
import { NOT_FOUND } from "@homeup/core/src/not-found";
import { RooftapTile } from "@/components/brand/rooftap-mark";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// An unknown address, inside the app's own frame. Without this file Next.js
// shows its own page, coloured by the device and not by the app's theme.
// Phone twin: apps/mobile/src/app/+not-found.tsx.
export default function NotFound() {
  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center gap-6 px-8 py-12">
      <RooftapTile size="xl" />
      <div className="space-y-1.5 text-center">
        <h1 className="font-heading text-2xl font-semibold text-foreground">{NOT_FOUND.title}</h1>
        <p className="max-w-sm text-sm text-muted-foreground">{NOT_FOUND.body}</p>
      </div>
      <Link href={NOT_FOUND.href} className={cn(buttonVariants({ size: "lg" }), "h-11 px-4")}>
        {NOT_FOUND.action}
      </Link>
    </div>
  );
}
