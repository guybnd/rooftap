import { cva, type VariantProps } from "class-variance-authority"
import { PILL_TEXT_SIZES, PILL_TONES as T } from "@homeup/core"

import { cn } from "@/lib/utils"

const pillVariants = cva(
  "inline-flex w-fit shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-xs leading-none font-medium whitespace-nowrap [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3",
  {
    variants: {
      variant: {
        default: [T.default.box, T.default.text],
        outline: [T.outline.box, T.outline.text],
        primary: [T.primary.box, T.primary.text],
        muted: [T.muted.box, T.muted.text],
        destructive: [T.destructive.box, T.destructive.text],
      },
      size: {
        default: ["h-5", PILL_TEXT_SIZES.default],
        sm: ["h-4 px-1.5", PILL_TEXT_SIZES.sm],
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Pill({
  className,
  variant = "default",
  size = "default",
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof pillVariants>) {
  return (
    <span
      data-slot="pill"
      data-variant={variant ?? undefined}
      className={cn(pillVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Pill, pillVariants }
