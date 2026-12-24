import * as React from "react"
import { cva } from "class-variance-authority"

import { LIST_ROWS, LIST_TITLE_LINES, capRows, keptChild, listShowMoreLabel, useFocusReveal, useLatched } from "@homeup/core"
import { cn } from "@/lib/utils"
import { EdgeLight } from "./edge-light"
import { HoldFillOverlay } from "@/components/ui/hold-fill-overlay"
import { ShowMoreRow } from "@/components/ui/show-more-row"

// Minimal `asChild` composition helper (no dependency exists in this repo yet).
// Clones the single child element, merging className/style and composing
// event handlers instead of letting one side silently clobber the other.
function mergeSlotProps(
  slotProps: Record<string, unknown>,
  childProps: Record<string, unknown>
) {
  const merged: Record<string, unknown> = { ...slotProps, ...childProps }

  for (const key in childProps) {
    const isHandler = key.startsWith("on") && typeof childProps[key] === "function"
    if (isHandler && typeof slotProps[key] === "function") {
      merged[key] = (...args: unknown[]) => {
        ;(childProps[key] as (...a: unknown[]) => void)(...args)
        // Radix Slot parity: the child handler can veto the slot's composed
        // handler by calling `event.preventDefault()`.
        const event = args[0] as { defaultPrevented?: boolean } | undefined
        if (!event?.defaultPrevented) {
          ;(slotProps[key] as (...a: unknown[]) => void)(...args)
        }
      }
    } else if (key === "className") {
      merged.className = cn(slotProps.className as string, childProps.className as string)
    } else if (key === "style") {
      merged.style = { ...(slotProps.style as object), ...(childProps.style as object) }
    }
  }

  return merged
}

function mergeRefs<T>(...refs: Array<React.Ref<T> | undefined>) {
  return (node: T | null) => {
    for (const ref of refs) {
      if (!ref) continue
      if (typeof ref === "function") ref(node)
      else (ref as React.RefObject<T | null>).current = node
    }
  }
}

interface SlotProps extends React.HTMLAttributes<HTMLElement> {
  ref?: React.Ref<HTMLElement>
  children?: React.ReactNode
}

function Slot({ children, ref, ...slotProps }: SlotProps) {
  if (!React.isValidElement(children)) return null
  const child = children as React.ReactElement<
    Record<string, unknown> & { ref?: React.Ref<HTMLElement> }
  >

  return React.cloneElement(child, {
    ...mergeSlotProps(slotProps, child.props ?? {}),
    ref: mergeRefs(ref, child.props?.ref),
  })
}

// H4: the outer `ListGroup` owns the single border level per view; rows
// inside it are never individually bordered cards -- hairline dividers
// (`divide-y`) between them replace the old per-row border/rounded/bg.
const listItemVariants = cva(
  "group/list-item relative flex w-full items-center gap-3 p-3 text-left text-sm text-card-foreground outline-none transition-colors hover:bg-accent/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset data-[expanded]:bg-accent/30 select-none [-webkit-touch-callout:none]"
)

interface ListItemProps extends Omit<React.ComponentProps<"div">, "ref"> {
  /** Render as the single child element (e.g. `Link`/`button`) instead of a `div`. */
  asChild?: boolean
  /** Whether the optional `ListItemBody` beneath this row is open. */
  expanded?: boolean
  /** FLUX-198: opt-in hold-to-edit fill (0→1, from `useLongPress`'s `trackProgress` option). Renders `<HoldFillOverlay>` behind the row's content. Omit for no behavior/DOM change. */
  holdProgress?: number
  ref?: React.Ref<HTMLElement>
}

function ListItem({
  asChild = false,
  expanded = false,
  holdProgress,
  className,
  children,
  ref,
  ...props
}: ListItemProps) {
  const Comp = (asChild ? Slot : "div") as React.ElementType
  return (
    <Comp
      ref={ref}
      data-slot="list-item"
      data-expanded={expanded ? "" : undefined}
      // Pop holds a sticker instead of filling it: the CSS shakes the row
      // while the hold runs and pops it free at the end (Hearth 8.2).
      data-holding={holdProgress !== undefined && holdProgress > 0 ? "" : undefined}
      className={cn(listItemVariants(), className)}
      {...props}
    >
      {asChild ? (
        children
      ) : (
        <>
          {holdProgress !== undefined && <HoldFillOverlay progress={holdProgress} />}
          {children}
        </>
      )}
    </Comp>
  )
}

/**
 * H4 list container: single border + shadow for the whole list, with
 * hairline dividers between `ListItem` rows. Wrap every list of `ListItem`
 * rows in this instead of a bare `space-y-*` div. Hearth v2: the soft
 * rounded-3xl card every list and tile shares.
 */
/**
 * The props are the phone's (`ListGroupProps` in packages/ui; twin-props.test.ts):
 * `sectionId`: the list's section, whose hue lights the card under the edge light (Graphite).
 * `bordered={false}`: a list inside a card or a sheet, with no border, shadow or fill of its own.
 * `pressable`: the whole card is one thing to press, so Pop sinks it with its row.
 * `cap`: rows shown before a "Show N more items" row (HOUP-1030), core LIST_ROWS
 * by default. A number sets the list's own cap; `false` shows every row, for a
 * list that is short by nature (a guard counts these).
 * `keep`: row keys that show wherever they fall in a cut list, the rows the
 * person just added (useAddedRows).
 * `footer`: a last row that belongs to the card and is no part of its list
 * ("Add card"). It stays under the Show more row, so a long list never hides it.
 */
function ListGroup({
  className,
  sectionId,
  children,
  bordered = true,
  pressable = false,
  cap = LIST_ROWS,
  keep,
  footer,
  ...props
}: React.ComponentProps<"div"> & { sectionId?: string; bordered?: boolean; pressable?: boolean; cap?: number | false; keep?: ReadonlySet<string>; footer?: React.ReactNode }) {
  const [showAll, setShowAll] = React.useState(false)
  // A focus link opening at a row behind the cut (useFocusReveal): show all, and keep them shown.
  const revealed = useLatched(useFocusReveal())
  const all = React.Children.toArray(children)
  const { shown, hidden } = cap === false ? { shown: all, hidden: 0 } : capRows(all, cap, showAll || revealed, keep?.size ? (child) => keptChild(child, keep) : undefined)
  return (
    <div
      data-slot="list-group"
      data-pressable={pressable ? "" : undefined}
      className={cn(
        "overflow-hidden rounded-3xl border border-border/60 bg-card shadow-[var(--card-shadow)] divide-y divide-border",
        !bordered && "border-0 bg-transparent shadow-none",
        sectionId && "relative",
        className
      )}
      {...props}
    >
      {sectionId && bordered && <EdgeLight sectionId={sectionId} />}
      {shown}
      {hidden > 0 && <ShowMoreRow label={listShowMoreLabel(hidden)} onPress={() => setShowAll(true)} />}
      {footer}
    </div>
  )
}

function ListItemLeading({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="list-item-leading"
      className={cn(
        "relative flex shrink-0 items-center justify-center text-muted-foreground [&_svg]:size-4",
        className
      )}
      {...props}
    />
  )
}

function ListItemContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="list-item-content"
      className={cn("relative flex min-w-0 flex-1 flex-col gap-0.5", className)}
      {...props}
    />
  )
}

function ListItemTitle({ className, children, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="list-item-title"
      className={cn(
        "flex min-w-0 items-center gap-1.5 truncate font-medium text-foreground",
        className
      )}
      {...props}
    >
      {isPlainText(children) ? <ListItemTitleText>{children}</ListItemTitleText> : children}
    </div>
  )
}

/** Text alone (a string, or a list of strings and numbers): the same test as the phone's shouldWrapTitleChildren. */
function isPlainText(children: React.ReactNode): boolean {
  if (Array.isArray(children)) return children.length > 0 && children.every((c) => c == null || typeof c === "string" || typeof c === "number" || typeof c === "boolean")
  return typeof children === "string" || typeof children === "number"
}

/**
 * A row title's words: they wrap to core LIST_TITLE_LINES lines, then end in
 * "..." (Guy's pick T2, HOUP-924). ListItemTitle wraps plain text in it; a row
 * that builds its own title (an inline editor, a done line) wraps its words.
 * Phone twin: packages/ui ListItemTitleText.
 */
function ListItemTitleText({ className, style, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="list-item-title-text"
      className={cn("min-w-0 overflow-hidden whitespace-normal break-words", className)}
      style={{ display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: LIST_TITLE_LINES, ...style }}
      {...props}
    />
  )
}

function ListItemMeta({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="list-item-meta"
      className={cn(
        // HOUP-253: `min-w-0` so this nested flex-wrap row can't push
        // `ListItemContent` wider than available space via its own
        // intrinsic content width, even though Content has `min-w-0 flex-1`.
        "flex min-w-0 flex-wrap items-center gap-1.5 [overflow-wrap:anywhere] text-xs text-muted-foreground",
        className
      )}
      {...props}
    />
  )
}

function ListItemTrailing({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="list-item-trailing"
      className={cn("relative flex shrink-0 items-center gap-1 text-muted-foreground", className)}
      {...props}
    />
  )
}

interface ListItemBodyProps extends React.ComponentProps<"div"> {
  /** Controls the collapse/expand animation independent of the root's `expanded` (kept in sync by the consumer). */
  expanded?: boolean
}

function ListItemBody({ expanded = false, className, children, ...props }: ListItemBodyProps) {
  return (
    <div
      data-slot="list-item-body"
      data-expanded={expanded ? "" : undefined}
      className={cn(
        "grid grid-rows-[0fr] bg-muted/20 transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none data-[expanded]:grid-rows-[1fr]",
        className
      )}
      {...props}
    >
      <div className="min-h-0 overflow-hidden px-3 pb-3">{children}</div>
    </div>
  )
}

export {
  ListItem,
  ListGroup,
  ListItemLeading,
  ListItemContent,
  ListItemTitle,
  ListItemTitleText,
  ListItemMeta,
  ListItemTrailing,
  ListItemBody,
  listItemVariants,
}
