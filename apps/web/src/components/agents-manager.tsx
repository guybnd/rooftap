"use client";

import { useDataCache } from "@/lib/data-cache";
import { useAgentsManager, type Agent } from "@homeup/core";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SettingsInset, SettingsPanel } from "@/components/settings-panel";
import { Contact, PlusIcon, TrashIcon, PencilIcon, CheckIcon, XIcon } from "@/components/ui/icons";
import { AgentDetailPopup } from "@/components/agent-detail-popup";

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
            <Button size="lg" variant="outline" className="px-3" onClick={list.add}>
              <PlusIcon className="h-4 w-4" />
              Add agent
            </Button>
          )
        }
      >
        {list.error && <p className="text-sm text-destructive">{list.error}</p>}

        {list.rows.length === 0 && !list.adding && (
          <p className="text-sm text-muted-foreground">
            No agents yet. Add one to assign them to listings.
          </p>
        )}

        {(list.adding || list.rows.length > 0) && (
          <SettingsInset>
            {list.adding && (
              <div className="flex items-center gap-2 p-2.5">
                <Input
                  placeholder="Name"
                  aria-label="Agent name"
                  value={fields.name}
                  onChange={(e) => set({ name: e.target.value })}
                  className="h-9 min-w-0 flex-1"
                  autoFocus
                  onKeyDown={(e) => e.key === "Enter" && list.save()}
                />
                <Input
                  placeholder="Phone"
                  aria-label="Agent phone"
                  value={fields.phone}
                  onChange={(e) => set({ phone: e.target.value })}
                  className="h-9 w-28"
                  onKeyDown={(e) => e.key === "Enter" && list.save()}
                />
                <Button size="icon" variant="ghost" onClick={list.save} aria-label="Save agent">
                  <CheckIcon className="h-4 w-4" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={list.cancel}
                  aria-label="Cancel"
                >
                  <XIcon className="h-4 w-4" />
                </Button>
              </div>
            )}

            {list.rows.map(({ agent, editing, meta, view, edit, remove }) => {
              if (editing) {
                return (
                  <div key={agent.id} className="space-y-2 p-2.5">
                    <div className="flex items-center gap-2">
                      <Input
                        value={fields.name}
                        onChange={(e) => set({ name: e.target.value })}
                        aria-label="Agent name"
                        className="h-9 min-w-0 flex-1"
                        autoFocus
                        onKeyDown={(e) => e.key === "Enter" && list.save()}
                      />
                      <Input
                        value={fields.phone}
                        onChange={(e) => set({ phone: e.target.value })}
                        aria-label="Agent phone"
                        className="h-9 w-28"
                        placeholder="Phone"
                        onKeyDown={(e) => e.key === "Enter" && list.save()}
                      />
                      <Button size="icon" variant="ghost" onClick={list.save} aria-label="Save agent">
                        <CheckIcon className="h-4 w-4" />
                      </Button>
                      <Button size="icon" variant="ghost" onClick={list.cancel} aria-label="Cancel edit">
                        <XIcon className="h-4 w-4" />
                      </Button>
                    </div>
                    <textarea
                      value={fields.notes}
                      onChange={(e) => set({ notes: e.target.value })}
                      placeholder="Notes (role, context)"
                      aria-label="Notes"
                      rows={2}
                      className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm placeholder:text-muted-foreground focus:outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
                    />
                  </div>
                );
              }
              return (
                <div key={agent.id} className="flex min-h-[52px] items-center gap-1 pr-2">
                  {/* The row opens the agent's detail; edit and remove trail it. */}
                  <button
                    type="button"
                    onClick={view}
                    className="flex min-w-0 flex-1 items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    aria-label={`View ${agent.name}`}
                  >
                    <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: agent.color }} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-foreground">{agent.name}</span>
                      {meta && <span className="mt-0.5 block truncate text-xs text-muted-foreground tabular-nums">{meta}</span>}
                    </span>
                  </button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="text-muted-foreground"
                    onClick={edit}
                    aria-label={`Edit ${agent.name}`}
                  >
                    <PencilIcon className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="text-muted-foreground hover:text-destructive"
                    onClick={remove}
                    aria-label={`Delete ${agent.name}`}
                  >
                    <TrashIcon className="h-3.5 w-3.5" />
                  </Button>
                </div>
              );
            })}
          </SettingsInset>
        )}
      </SettingsPanel>

      {list.detail && (
        <AgentDetailPopup agent={list.detail} onClose={list.closeDetail} />
      )}
    </>
  );
}
