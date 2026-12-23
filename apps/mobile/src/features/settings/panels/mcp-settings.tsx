// HOUP-84: native port of apps/web/src/components/mcp-settings.tsx (HOUP-26)
// — MCP server on/off, read-only, and per-tool allowlist for the caller's
// PAT-authenticated agent access. Persists straight to the `user_settings`
// table via the mobile Supabase client (same upsert+onConflict:'user_id'
// pattern web uses, and the same pattern apps/mobile/src/app/(tabs)/costs/index.tsx
// already uses for other per-user settings) rather than going through a
// Next.js API route — both platforms converge on the one row, no new
// backend surface needed. Both platforms use the settings shell's Switch rows
// and the app's own checkbox rows (settings-panel.tsx). MCP_TOOLS comes from
// @homeup/core, the same list web's panel and the MCP route use.
import * as React from 'react';
import { View } from 'react-native';
import { ChevronRight, Server } from '@homeup/ui/src/icons';
import {
  Button,
  ListItem,
  ListItemContent,
  ListItemMeta,
  ListItemTitle,
  ListItemTrailing,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  Text,
  haptics,
} from '@homeup/ui';
import { useDataCache } from '@/lib/data-cache';
import { api, serverSession } from '@/lib/api-client';
import { getCurrentSupabaseClient } from '@/lib/supabase-client';
import {
  MCP_TOOLS,
  connectedAppMeta,
  connectedAppName,
  connectedAppSince,
  mcpToolsForModules,
  saveUserSettings,
  useConnectedApps,
  useModules,
  type AppAccess,
  type ConnectedApp,
  type McpToolMeta,
} from '@homeup/core';
import { AppAccessChoices } from './app-access-choices';
import {
  SavingHint,
  SettingsCheckbox,
  SettingsInset,
  SettingsLabel,
  SettingsPanel,
  SettingsSwitchRow,
} from './settings-panel';

// The allowlist is saved over every tool, so a tool whose module is off keeps
// its checkbox state for when the module comes back; only the list shown follows
// the household's modules.
const ALL_TOOL_NAMES = MCP_TOOLS.map((t) => t.name);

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
  // One inset fill per group, no hairlines between the checkbox rows.
  return (
    <View className="overflow-hidden rounded-xl bg-muted/30 pb-1" accessibilityLabel={`${label} tools`}>
      <Text className="px-3.5 pb-0.5 pt-3 text-xs font-medium text-muted-foreground">{label}</Text>
      {tools.map((tool) => (
        // Tool names stay in code type: they are the literal identifiers an
        // agent calls, not prose.
        <SettingsCheckbox
          key={tool.name}
          checked={checked.has(tool.name)}
          disabled={disabled}
          onChange={() => onToggle(tool.name)}
        >
          <Text numberOfLines={1} className="font-mono text-xs text-foreground">
            {tool.name}
          </Text>
        </SettingsCheckbox>
      ))}
    </View>
  );
}

/**
 * HOUP-26 port: MCP server on/off, read-only, and per-tool allowlist for the
 * caller's PAT-authenticated agent access. Reads from useDataCache().userSettings;
 * persists via a direct upsert+refresh to `user_settings`. A checked-tool set of
 * every MCP_TOOLS name maps to allowed_tools=null ("all") on save, mirroring the
 * null/empty semantics defined web-side in src/lib/mcp-settings.ts.
 */
export function McpSettings() {
  const { userSettings, refresh } = useDataCache();
  const [enabled, setEnabledState] = React.useState(true);
  const [readOnly, setReadOnlyState] = React.useState(false);
  const [checked, setChecked] = React.useState<Set<string>>(new Set(ALL_TOOL_NAMES));
  const [saving, setSaving] = React.useState(false);
  const modules = useModules();
  const shown = mcpToolsForModules(modules.enabled);
  const readTools = shown.filter((t) => t.kind === 'read');
  const writeTools = shown.filter((t) => t.kind === 'write');

  React.useEffect(() => {
    if (!userSettings) return;
    setEnabledState(userSettings.mcp_enabled ?? true);
    setReadOnlyState(userSettings.mcp_read_only ?? false);
    const allowed = userSettings.mcp_allowed_tools;
    setChecked(allowed == null ? new Set(ALL_TOOL_NAMES) : new Set(allowed));
  }, [userSettings]);

  const persist = React.useCallback(
    async (patch: { mcp_enabled?: boolean; mcp_read_only?: boolean; mcp_allowed_tools?: string[] | null }) => {
      setSaving(true);
      try {
        await saveUserSettings(getCurrentSupabaseClient(), patch);
        // Refresh even when the save fails, so the panel shows the stored value again.
        await refresh();
      } finally {
        setSaving(false);
      }
    },
    [refresh]
  );

  const toggleEnabled = React.useCallback(() => {
    const next = !enabled;
    setEnabledState(next);
    persist({ mcp_enabled: next });
  }, [enabled, persist]);

  const toggleReadOnly = React.useCallback(() => {
    const next = !readOnly;
    setReadOnlyState(next);
    persist({ mcp_read_only: next });
  }, [readOnly, persist]);

  const toggleTool = React.useCallback(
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
      {modules.server('mcp.connected-apps') && <ConnectedApps />}

      <View className="gap-2">
        <SettingsLabel>Allowed tools</SettingsLabel>
        {shown.length === 0 && (
          <Text className="px-1 text-caption text-muted-foreground">
            No tools yet. Tasks, Calendar, Costs and Groceries each bring their own when switched on.
          </Text>
        )}
        {readTools.length > 0 && (
          <ToolGroup label="Read" tools={readTools} checked={checked} disabled={!enabled} onToggle={toggleTool} />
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
      </View>

      <SavingHint show={saving} />
    </SettingsPanel>
  );
}

// Port of web's ConnectedApps (components/mcp-settings.tsx): apps connected
// by signing in to Rooftap, with the address to give them. Tapping one opens
// what it may do and Disconnect.
function ConnectedApps() {
  const { apps, error, busy, setAccess, disconnect } = useConnectedApps(api);
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [origin, setOrigin] = React.useState('');
  const open = apps.find((a) => a.id === openId) ?? null;

  React.useEffect(() => {
    // No server yet: the list says it could not load.
    serverSession().then((s) => setOrigin(s.origin), () => {});
  }, []);

  return (
    <View className="gap-2">
      <SettingsLabel>Connected apps</SettingsLabel>
      <Text className="px-1 text-caption text-muted-foreground">
        Apps like Claude can connect by signing in. Add this address as a custom connector:{' '}
        <Text selectable className="font-mono text-caption text-foreground">
          {origin}/api/mcp
        </Text>
      </Text>
      {apps.length > 0 && (
        <SettingsInset>
          {apps.map((app) => (
            <ListItem key={app.id} onPress={() => setOpenId(app.id)} accessibilityLabel={connectedAppName(app)}>
              <ListItemContent>
                <ListItemTitle>{connectedAppName(app)}</ListItemTitle>
                <ListItemMeta>
                  <Text numberOfLines={1} className="text-caption text-muted-foreground">
                    {connectedAppMeta(app)}
                  </Text>
                </ListItemMeta>
              </ListItemContent>
              <ListItemTrailing className="mt-0 self-center">
                <ChevronRight size={16} className="text-muted-foreground" />
              </ListItemTrailing>
            </ListItem>
          ))}
        </SettingsInset>
      )}
      {error && !open && <Text className="px-1 text-caption text-destructive">{error.message}</Text>}
      <ConnectedAppSheet
        app={open}
        busy={busy}
        error={error && error.appId === openId ? error.message : null}
        onClose={() => setOpenId(null)}
        onAccess={setAccess}
        onDisconnect={async (id) => {
          if (await disconnect(id)) haptics.warn();
        }}
      />
    </View>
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
  const [shown, setShown] = React.useState(app);
  if (app && app !== shown) setShown(app);
  return (
    <Sheet open={!!app} onOpenChange={(next) => !next && onClose()}>
      <SheetContent side="bottom">
        {shown && (
          <>
            <SheetHeader>
              <SheetTitle>{connectedAppName(shown)}</SheetTitle>
              <SheetDescription>{connectedAppSince(shown)}</SheetDescription>
            </SheetHeader>
            <View className="gap-4 px-4 pb-4">
              {shown.access && (
                <AppAccessChoices value={shown.access} onChange={(next) => onAccess(shown.id, next)} disabled={busy} />
              )}
              {error && <Text className="px-1 text-caption text-destructive">{error}</Text>}
              {/* E4: destructive is danger text, no fill. */}
              <Button variant="ghost" disabled={busy} onPress={() => onDisconnect(shown.id)} className="border border-border/60" textClassName="text-destructive">
                Disconnect
              </Button>
            </View>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
