// What's new rows (whats-new/README.md), shared by the launch sheet and the
// history in Settings > About & updates. Each entry is a line item led by its
// section's tile (Hearth H2), title and one caption, with an optional "Show me"
// link trailing (the only coral, M3). Release headers are micro labels.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { ChevronDown, ChevronRight, Sparkles } from '@homeup/ui/src/icons';
import { LeadingTile, ListGroup, ShowMoreRow, useDrawInSteps, ListItem, ListItemContent, ListItemLeading, ListItemMeta, ListItemTitle, ListItemTrailing, Text, usePopBlock, useThemeMaterial } from '@homeup/ui';

/**
 * Pop: the grey inset read muddy on a coloured card with dark text on it
 * (Guy's About shot, Dec 5): the rows sit on the card inside one frame.
 */
function usePopInsetFrame(): object | undefined {
  const { pop, look } = useThemeMaterial();
  const onBlock = usePopBlock() !== null;
  if (!pop) return undefined;
  return { borderWidth: 2, borderRadius: 16, borderColor: onBlock ? look.ink : look.rule, backgroundColor: 'transparent' };
}
import {
  changesLabel,
  fixesLabel,
  historyRows,
  showMoreChangesLabel,
  type WhatsNewEntry,
  type WhatsNewGroupsProps,
  useWhatsNewGroups,
  useWhatsNewRelease,
  whatsNewTile,
  whatsNewActionLabel,
  moreChangesLabel,
} from '@homeup/core';
import { sectionIcons } from '@/lib/section-icons';

export function tileFor(entry: WhatsNewEntry) {
  const { sectionId, iconId, label } = whatsNewTile(entry);
  return { sectionId, Icon: (iconId && sectionIcons[iconId]) || Sparkles, label };
}

// Memo: a release draws its rows in steps, and each step must build only its new rows, not every row above them again.
export const WhatsNewRow = React.memo(function WhatsNewRow({ entry, onOpen }: { entry: WhatsNewEntry; onOpen?: (link: string) => void }) {
  const { sectionId, Icon } = tileFor(entry);
  const link = onOpen && entry.link;
  return (
    <ListItem
      onPress={link ? () => onOpen(link) : undefined}
      accessibilityRole={link ? 'link' : undefined}
      accessibilityHint={link ? whatsNewActionLabel(entry) : undefined}
    >
      <ListItemLeading>
        <LeadingTile sectionId={sectionId} Icon={Icon} size="md" />
      </ListItemLeading>
      <ListItemContent>
        <ListItemTitle>{entry.title}</ListItemTitle>
        <ListItemMeta>{entry.body}</ListItemMeta>
      </ListItemContent>
      {link && (
        <ListItemTrailing>
          <Text className="text-caption font-semibold text-primary">{whatsNewActionLabel(entry)}</Text>
        </ListItemTrailing>
      )}
    </ListItem>
  );
});

function FixesRow({ fixes }: { fixes: WhatsNewEntry[] }) {
  const [open, setOpen] = React.useState(false);
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <View>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        className="min-h-12 flex-row items-center justify-between px-3.5 py-3"
      >
        <Text className="text-caption text-muted-foreground">{fixesLabel(fixes.length)}</Text>
        <Chevron size={16} className="text-muted-foreground" />
      </Pressable>
      {open && (
        <View className="gap-2 px-3.5 pb-3">
          {fixes.map((f) => (
            <Text key={f.id} className="text-caption text-muted-foreground">
              {f.title}. {f.body}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}

/**
 * An open release's rows. In the history (`cut`) it shows the newest few and a
 * "Show N more" row (core historyRows); the rest draw top first when pressed
 * (shared useDrawInSteps, HOUP-965), since a release can hold over a hundred changes.
 */
function OpenGroup({
  entries,
  onOpen,
  cut,
  className,
  style,
}: {
  entries: readonly WhatsNewEntry[];
  onOpen?: (link: string) => void;
  cut: boolean;
  className: string;
  style: object | undefined;
}) {
  const { shown: rows, hidden, showMore } = useWhatsNewRelease(entries, cut);
  const drawn = useDrawInSteps(rows.length);
  // The rows are ListGroup's direct children, so it draws its dividers between them.
  return (
    <ListGroup cap={false} bordered={false} className={className} style={style}>
      {rows.slice(0, drawn).map((e) => (
        <WhatsNewRow key={e.id} entry={e} onOpen={onOpen} />
      ))}
      {hidden > 0 ? <ShowMoreRow label={showMoreChangesLabel(hidden)} onPress={showMore} /> : null}
    </ListGroup>
  );
}

const MICRO_LABEL = 'px-1 pb-1.5 text-micro-label uppercase text-muted-foreground';

export function WhatsNewGroups(props: WhatsNewGroupsProps) {
  const { view, onOpen, onMore, collapsible } = props;
  const { groups, headers, footer } = useWhatsNewGroups(props);
  const popFrame = usePopInsetFrame();
  return (
    <View className="gap-4">
      {groups.map(({ key, label, open, toggle, entries }) => {
        const Chevron = open ? ChevronDown : ChevronRight;
        return (
          <View key={key}>
            {collapsible ? (
              <Pressable
                onPress={toggle}
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
                accessibilityLabel={`${label}, ${changesLabel(entries.length)}`}
                className="min-h-11 flex-row items-center gap-1.5 px-1 pb-1.5"
              >
                <Chevron size={14} className="text-muted-foreground" />
                <Text className="flex-1 text-micro-label uppercase text-muted-foreground">{label}</Text>
                <Text className="text-caption text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>{changesLabel(entries.length)}</Text>
              </Pressable>
            ) : (
              headers && <Text className={MICRO_LABEL}>{label}</Text>
            )}
            {open && (
              <OpenGroup entries={entries} onOpen={onOpen} cut={!!collapsible} className={popFrame ? 'overflow-hidden' : 'overflow-hidden rounded-[20px] bg-muted'} style={popFrame} />
            )}
          </View>
        );
      })}
      {footer && (
        <ListGroup bordered={false} className={popFrame ? 'overflow-hidden' : 'overflow-hidden rounded-[20px] bg-muted'} style={popFrame}>
          {view.moreCount > 0 && (
            <ListItem onPress={onMore} accessibilityRole="link">
              <ListItemContent>
                <ListItemTitle>{moreChangesLabel(view.moreCount)}</ListItemTitle>
              </ListItemContent>
              <ListItemTrailing>
                <ChevronRight size={16} className="text-muted-foreground" />
              </ListItemTrailing>
            </ListItem>
          )}
          {view.fixes.length > 0 && <FixesRow fixes={view.fixes} />}
        </ListGroup>
      )}
    </View>
  );
}
