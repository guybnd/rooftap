// HOUP-84: native port of apps/web/src/components/agents-manager.tsx — the
// zero-prop settings-registry entry for the "search" section (registered in
// settings-registry.ts, rendered as <Panel /> with no props per
// settings-content.tsx). Owns its own agents$/apartmentAgents$ Legend-State
// stores directly (same contract every other panel here follows) and
// composes AgentDetailPopup — this ticket's sibling port — for the
// tap-through detail view, exactly like web composes AgentDetailPopup inline.
//
// agent-selector.tsx/agent-filter.tsx/multi-agent-selector.tsx (also ported
// this ticket) are NOT used by this manager: on web they aren't either — the
// manager IS the CRUD surface agents are picked *from*, not a picker itself.
// They're ported standalone, fully working and independently exported, for
// future consumers (apartment/appointment forms, a listings filter bar) per
// the ticket's plan — see each file's own header comment.
import { View } from 'react-native';
import { Check, Contact, Pencil, Plus, Trash2, X } from '@homeup/ui/src/icons';
import {
  Text,
  Button,
  Input,
  ListItem,
  ListItemContent,
  ListItemLeading,
  ListItemMeta,
  ListItemTitle,
  ListItemTrailing,
} from '@homeup/ui';
import { useAgentsManager, type Agent } from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { AgentDetailPopup } from './agent-detail-popup';
import { SettingsInset, SettingsPanel } from './settings-panel';

export function AgentsManager() {
  const { group, currentUserId } = useDataCache();
  const list = useAgentsManager(group?.id, currentUserId);
  const { fields, set } = list;

  return (
    <>
      <SettingsPanel
        icon={Contact}
        title="Agents"
        action={
          !list.adding && (
            <Button size="sm" variant="outline" className="px-3" onPress={list.add}>
              <Plus size={14} className="text-foreground" />
              <Text className="text-[0.8rem] font-medium text-foreground">Add agent</Text>
            </Button>
          )
        }
      >
        {list.error && <Text className="px-1 text-sm text-destructive">{list.error}</Text>}

        {list.rows.length === 0 && !list.adding && (
          <Text className="px-1 text-body text-muted-foreground">No agents yet. Add one to assign them to listings.</Text>
        )}

        {(list.adding || list.rows.length > 0) && (
          <SettingsInset>
            {list.adding && (
              <View className="flex-row items-center gap-1.5 p-2.5">
                <Input
                  value={fields.name}
                  onChangeText={(name) => set({ name })}
                  placeholder="Name"
                  accessibilityLabel="Agent name"
                  autoFocus
                  onSubmitEditing={list.save}
                  className="h-9 min-w-0 flex-1"
                />
                <Input
                  value={fields.phone}
                  onChangeText={(phone) => set({ phone })}
                  placeholder="Phone"
                  accessibilityLabel="Agent phone"
                  keyboardType="phone-pad"
                  onSubmitEditing={list.save}
                  className="h-9 w-28"
                />
                <Button size="icon-sm" variant="ghost" onPress={list.save} accessibilityLabel="Save agent">
                  <Check size={16} className="text-foreground" />
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  onPress={list.cancel}
                  accessibilityLabel="Cancel"
                >
                  <X size={16} className="text-foreground" />
                </Button>
              </View>
            )}

            {list.rows.map(({ agent, editing, meta, view, edit, remove }) => {
              if (editing) {
                return (
                  <View key={agent.id} className="gap-2 p-2.5">
                    <View className="flex-row items-center gap-1.5">
                      <Input
                        value={fields.name}
                        onChangeText={(name) => set({ name })}
                        accessibilityLabel="Agent name"
                        autoFocus
                        className="h-9 min-w-0 flex-1"
                        onSubmitEditing={list.save}
                      />
                      <Input
                        value={fields.phone}
                        onChangeText={(phone) => set({ phone })}
                        placeholder="Phone"
                        accessibilityLabel="Agent phone"
                        keyboardType="phone-pad"
                        className="h-9 w-28"
                        onSubmitEditing={list.save}
                      />
                      <Button size="icon-sm" variant="ghost" onPress={list.save} accessibilityLabel="Save agent">
                        <Check size={16} className="text-foreground" />
                      </Button>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        onPress={list.cancel}
                        accessibilityLabel="Cancel edit"
                      >
                        <X size={16} className="text-foreground" />
                      </Button>
                    </View>
                    <Input
                      value={fields.notes}
                      onChangeText={(notes) => set({ notes })}
                      placeholder="Notes (role, context)"
                      accessibilityLabel="Notes"
                      multiline
                      numberOfLines={2}
                      textAlignVertical="top"
                      className="h-auto min-h-16 py-2"
                    />
                  </View>
                );
              }
              return (
                // The row opens the agent's detail; edit and remove trail it.
                <ListItem
                  key={agent.id}
                  onPress={view}
                  accessibilityRole="button"
                  accessibilityLabel={`View ${agent.name}`}
                  className="min-h-[52px] items-center py-2 pl-3.5 pr-1"
                >
                  <ListItemLeading className="mt-0">
                    <View className="size-2.5 rounded-full" style={{ backgroundColor: agent.color }} />
                  </ListItemLeading>
                  <ListItemContent>
                    <ListItemTitle>{agent.name}</ListItemTitle>
                    {meta ? (
                      <ListItemMeta>
                        <Text numberOfLines={1} className="text-caption tabular-nums text-muted-foreground">
                          {meta}
                        </Text>
                      </ListItemMeta>
                    ) : null}
                  </ListItemContent>
                  <ListItemTrailing className="mt-0 gap-0">
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      onPress={edit}
                      accessibilityLabel={`Edit ${agent.name}`}
                    >
                      <Pencil size={15} className="text-muted-foreground" />
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      onPress={remove}
                      accessibilityLabel={`Delete ${agent.name}`}
                    >
                      <Trash2 size={15} className="text-muted-foreground" />
                    </Button>
                  </ListItemTrailing>
                </ListItem>
              );
            })}
          </SettingsInset>
        )}
      </SettingsPanel>

      <AgentDetailPopup agent={list.detail} onClose={list.closeDetail} />
    </>
  );
}
