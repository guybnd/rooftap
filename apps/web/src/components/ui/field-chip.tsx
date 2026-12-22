import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

// A ringed chip that shows one guessed field (type, folder, end date, tag)
// and opens what changes it on a tap. It is a quiet ring on a dim fill, not a
// sticker: a set field wears the theme's chip ring (--field-chip-set), an
// empty one a faint ring and "+ Label". The `ghost` tone is the same ring with
// no fill, for a quiet action beside a card's title (Undo).
// The theme styles it through [data-slot="field-chip"] in globals.css.
const fieldChipVariants = cva(
  "inline-flex max-w-full shrink-0 items-center gap-1 rounded-full border-[1.5px] font-semibold whitespace-nowrap [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      tone: {
        field: "h-[26px] px-2.5 text-xs [&_svg]:size-3",
        ghost: "h-7 px-2.5 text-xs font-bold [&_svg]:size-3.5",
      },
    },
    defaultVariants: { tone: "field" },
  }
)

function FieldChip({
  className,
  tone = "field",
  set = false,
  type = "button",
  ...props
}: React.ComponentProps<"button"> & VariantProps<typeof fieldChipVariants> & { set?: boolean }) {
  return (
    <button
      type={type}
      data-slot="field-chip"
      data-tone={tone ?? undefined}
      data-set={set || undefined}
      className={cn(fieldChipVariants({ tone, className }))}
      {...props}
    />
  )
}

export { FieldChip, fieldChipVariants }
