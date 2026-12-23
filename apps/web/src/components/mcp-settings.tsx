"use client";

import { api } from "@/lib/api-client";
import {
  connectedAppMeta,
  connectedAppName,
  connectedAppSince,
  saveUserSettings,
  useConnectedApps,
  type AppAccess,
  type ConnectedApp,
} from "@homeup/core";
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useDataCache } from "@/lib/data-cache";
import {
  SavingHint,
  SettingsCheckbox,
  SettingsInset,
  SettingsLabel,
  SettingsPanel,
  SettingsSwitchRow,
} from "@/components/settings-panel";
import { ChevronRight, Server } from "@/components/ui/icons";
import { AppAccessChoices } from "@/components/app-access-choices";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { SheetTitle } from "@/components/ui/sheet";
import { ListItem, ListItemContent, ListItemMeta, ListItemTitle, ListItemTrailing } from "@/components/ui/list-item";
import { useModules } from "@homeup/core";
import { MCP_TOOLS, mcpToolsForModules, type McpToolMeta } from "@/lib/mcp-tools";

// The allowlist is saved over every tool, so a tool whose module is off keeps
// its checkbox state for when the module comes back; only the list shown follows
// the household's modules.
const ALL_TOOL_NAMES = MCP_TOOLS.map((t) => t.name);

/**
 * HOUP-26: MCP server on/off, read-only, and per-tool allowlist for the
 * caller's PAT-authenticated agent access (src/app/api/mcp/route.ts). Reads
 * from useDataCache().userSettings; persists via the upsert+refresh pattern
 * (household-settings.tsx). A checked-tool set of every MCP_TOOLS name maps
 * to allowed_tools=null ("all") on save, mirroring the null/empty semantics
 * defined in src/lib/mcp-settings.ts.
 */
export function McpSettings() {
  const { userSettings, refresh } = useDataCache();
  const [enabled, setEnabledState] = useState(true);
  const [readOnly, setReadOnlyState] = useState(false);
  const [checked, setChecked] = useState<Set<string>>(new Set(ALL_TOOL_NAMES));
  const [saving, setSaving] = useState(false);
  const modules = useModules();
  const shown = mcpToolsForModules(modules.enabled);
  const readTools = shown.filter((t) => t.kind === "read");
  const writeTools = shown.filter((t) => t.kind === "write");

  useEffect(() => {
    if (!userSettings) return;
    setEnabledState(userSettings.mcp_enabled ?? true);
    setReadOnlyState(userSettings.mcp_read_only ?? false);
    const allowed = userSettings.mcp_allowed_tools;
    setChecked(allowed == null ? new Set(ALL_TOOL_NAMES) : new Set(allowed));
  }, [userSettings]);

  const persist = useCallback(
    async (patch: {
      mcp_enabled?: boolean;
      mcp_read_only?: boolean;
      mcp_allowed_tools?: string[] | null;
    }) => {
      setSaving(true);
      await saveUserSettings(createClient(), patch);
      // Refresh even when the save fails, so the panel shows the stored value again.
      await refresh();
      setSaving(false);
    },
    [refresh]
  );

  const toggleEnabled = useCallback(() => {
    const next = !enabled;
    setEnabledState(next);
    persist({ mcp_enabled: next });
  }, [enabled, persist]);

  const toggleReadOnly = useCallback(() => {
    const next = !readOnly;
    setReadOnlyState(next);
    persist({ mcp_read_only: next });
  }, [readOnly, persist]);

  const toggleTool = useCallback(
    (name: string) => {
      const next = new Set(checked);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      setChecked(next);
      const allChecked = ALL_TOOL_NAMES.every((n) => next.has(n));
      persist({ mcp_allowed_tools: allChecked ? null : ALL_TOOL_NAMES.filter((n) => next.has(n)) });
    },
    [checked, persist]
  );

  return (
    <SettingsPanel
      icon={Server}
      title="MCP server"
      description="What an outside agent using your API key can do through Rooftap's MCP server."
    >
      <SettingsInset>
        <SettingsSwitchRow
          title="MCP access"
          description="Off blocks your API key and connected apps. It only affects you."
          checked={enabled}
          onChange={toggleEnabled}
        />
        <SettingsSwitchRow
          title="Read-only"
          description="The agent can read, never create, update or delete."
          checked={readOnly}
          onChange={toggleReadOnly}
          disabled={!enabled}
        />
      </SettingsInset>

      {/* Needs a server with MCP sign-in (core server-features.ts). */}
      {modules.server("mcp.connected-apps") && <ConnectedApps />}

      <div className="space-y-1.5">
        <SettingsLabel>Allowed tools</SettingsLabel>
        {shown.length === 0 && (
          <p className="px-1 text-xs text-muted-foreground">
            No tools yet. Tasks, Calendar, Costs and Groceries each bring their own when switched on.
          </p>
        )}
        {readTools.length > 0 && (
          <ToolGroup
            label="Read"
            tools={readTools}
            checked={checked}
            disabled={!enabled}
            onToggle={toggleTool}
          />
        )}
        {writeTools.length > 0 && (
          <ToolGroup
            label="Write"
            tools={writeTools}
            checked={checked}
            disabled={!enabled || readOnly}
            onToggle={toggleTool}
          />
        )}
      </div>

      <SavingHint show={saving} />
    </SettingsPanel>
  );
}

// Apps connected by signing in to Rooftap (MCP sign-in, lib/mcp-oauth.ts),
// with the address to give them. Tapping one opens what it may do and
// Disconnect. The bot API key panel covers key-based agents.
function ConnectedApps() {
  const { apps, error, busy, setAccess, disconnect } = useConnectedApps(api);
  const [openId, setOpenId] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");
  const open = apps.find((a) => a.id === openId) ?? null;

  useEffect(() => setOrigin(window.location.origin), []);

  return (
    <div className="space-y-1.5">
      <SettingsLabel>Connected apps</SettingsLabel>
      <p className="px-1 text-xs text-muted-foreground">
        Apps like Claude can connect by signing in. Add this address as a custom connector:{" "}
        <code className="font-mono text-foreground">{origin}/api/mcp</code>
      </p>
      {apps.length > 0 && (
        <SettingsInset>
          {apps.map((app) => (
            <ListItem key={app.id} asChild>
              <button type="button" onClick={() => setOpenId(app.id)}>
                <ListItemContent>
                  <ListItemTitle>{connectedAppName(app)}</ListItemTitle>
                  <ListItemMeta>{connectedAppMeta(app)}</ListItemMeta>
                </ListItemContent>
                <ListItemTrailing>
                  <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
                </ListItemTrailing>
              </button>
            </ListItem>
          ))}
        </SettingsInset>
      )}
      {error && !open && <p className="px-1 text-xs text-destructive">{error.message}</p>}
      <ConnectedAppSheet
        app={open}
        busy={busy}
        error={error && error.appId === openId ? error.message : null}
        onClose={() => setOpenId(null)}
        onAccess={setAccess}
        onDisconnect={disconnect}
      />
    </div>
  );
}

/** One connected app, opened: what it may do, and Disconnect. */
function ConnectedAppSheet({
  app,
  busy,
  error,
  onClose,
  onAccess,
  onDisconnect,
}: {
  app: ConnectedApp | null;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onAccess: (id: string, access: AppAccess) => void;
  onDisconnect: (id: string) => void;
}) {
  // The sheet slides away with the app it showed.
  const [shown, setShown] = useState(app);
  if (app && app !== shown) setShown(app);
  return (
    <BottomSheet
      open={!!app}
      onOpenChange={(next) => !next && onClose()}
      overlayClassName="bg-black/40"
      className="max-h-[88vh] overflow-y-auto rounded-t-3xl border-t border-border/60 bg-card pb-[max(1rem,env(safe-area-inset-bottom))] text-card-foreground sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:border"
      handleClassName="sm:hidden"
    >
      {shown && (
        <div className="space-y-4 px-4 pt-1 sm:pt-4">
          <div>
            <SheetTitle className="font-semibold">{connectedAppName(shown)}</SheetTitle>
            <p className="mt-1 text-xs text-muted-foreground">{connectedAppSince(shown)}</p>
          </div>
          {shown.access && (
            <AppAccessChoices value={shown.access} onChange={(next) => onAccess(shown.id, next)} disabled={busy} />
          )}
          {error && <p className="px-1 text-xs text-destructive">{error}</p>}
          {/* E4: destructive is danger text, no fill. */}
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => onDisconnect(shown.id)}
            className="w-full border border-border/60 text-destructive hover:bg-destructive/10 hover:text-destructive"
          >
            Disconnect
          </Button>
        </div>
      )}
    </BottomSheet>
  );
}

function ToolGroup({
  label,
  tools,
  checked,
  disabled,
  onToggle,
}: {
  label: string;
  tools: McpToolMeta[];
  checked: Set<string>;
  disabled: boolean;
  onToggle: (name: string) => void;
}) {
  return (
    <SettingsInset role="group" aria-label={`${label} tools`} className="mt-2 divide-y-0 pb-1 first-of-type:mt-0">
      <p className="px-3.5 pb-0.5 pt-3 text-xs font-medium text-muted-foreground">{label}</p>
      {tools.map((tool) => (
        // Tool names stay in code type: they are the literal identifiers an
        // agent calls, not prose.
        <SettingsCheckbox
          key={tool.name}
          checked={checked.has(tool.name)}
          disabled={disabled}
          onChange={() => onToggle(tool.name)}
        >
          <code className="font-mono text-xs">{tool.name}</code>
        </SettingsCheckbox>
      ))}
    </SettingsInset>
  );
}
