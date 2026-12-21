// The row under a cut list: "Show 12 more items" with a chevron (HOUP-1025).
// One row for every capped list on the web (What's new history, Home's
// Upcoming); the label and the cut come from core capped-list.ts. Phone twin:
// packages/ui/src/components/show-more-row.tsx.
import { ChevronDown } from "@/components/ui/icons";
import { ListGroup, ListItem, ListItemContent, ListItemTrailing } from "@/components/ui/list-item";

/** `card`: the row stands alone under a list (Home), in its own card; without it, it is the last row of a ListGroup. */
export function ShowMoreRow({ label, onPress, card = false, className }: { label: string; onPress: () => void; card?: boolean; className?: string }) {
  const row = (
    <ListItem asChild>
      <button type="button" onClick={onPress} aria-expanded={false} className="w-full cursor-pointer text-left">
        <ListItemContent>
          <span className="text-xs text-muted-foreground">{label}</span>
        </ListItemContent>
        <ListItemTrailing>
          <ChevronDown className="size-4 text-muted-foreground" />
        </ListItemTrailing>
      </button>
    </ListItem>
  );
  return card ? <ListGroup className={className}>{row}</ListGroup> : row;
}
