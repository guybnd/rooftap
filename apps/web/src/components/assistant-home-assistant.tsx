"use client";

// HOUP-449: Settings > Assistant > Home Assistant. Connects the assistant to
// the household's Home Assistant through its MCP Server integration, with a
// long-lived access token. Everyone sees whether it is connected; owners
// connect it, set what the assistant may do there (Read, Ask first, Act),
// switch single tools off, and disconnect. The token never comes back from
// the server, only its last four characters. One primary action (PC).
// Native twin: apps/mobile/src/features/settings/panels/assistant-home-assistant.tsx.

import { HousePlug } from "@/components/ui/icons";
import {
  HOME_ASSISTANT_HELP,
  TRUST_OPTIONS,
  homeAssistantDescription,
  homeAssistantToolAllowed,
  homeAssistantToolLabel,
  useHomeAssistant,
  type TrustLevel,
} from "@homeup/core";
import { assistantApi } from "@/lib/assistant-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SettingsInset, SettingsPanel, SettingsSwitchRow } from "@/components/settings-panel";

export function AssistantHomeAssistant() {
  const ha = useHomeAssistant(assistantApi);
  const { status, connection, owner, tools, busy, editing } = ha;
  if (!status) return null;

  return (
    <SettingsPanel
      icon={HousePlug}
      title="Home Assistant"
      description={homeAssistantDescription(status)}
    >
      <div className="space-y-3">
        {connection && (
          <SettingsInset>
            <div className="flex min-h-[52px] items-center gap-3 px-3.5 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-foreground">Connected to {ha.host}</p>
                <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">Token ending {connection.last4}</p>
              </div>
              {owner && !editing && (
                <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={ha.edit}
                >
                  Change
                </Button>
              )}
              {owner && (
                <Button variant="ghost" disabled={busy} onClick={() => void ha.disconnect()}>
                  Disconnect
                </Button>
              )}
            </div>
            {owner && (
              <div className="flex min-h-[52px] items-center gap-3 px-3.5 py-2.5">
                <p className="min-w-0 flex-1 text-sm font-medium text-foreground">What it may do</p>
                <SegmentedControl<TrustLevel>
                  ariaLabel="Home Assistant access"
                  size="sm"
                  value={connection.trust}
                  options={TRUST_OPTIONS}
                  onChange={ha.setTrust}
                />
              </div>
            )}
          </SettingsInset>
        )}

        {ha.showForm && (
          <div className="space-y-2">
            <Input
              aria-label="Home Assistant address"
              placeholder="https://home.example.com"
              inputMode="url"
              autoComplete="off"
              value={ha.url}
              onChange={(e) => ha.setUrl(e.target.value)}
              disabled={busy}
            />
            <Input
              type="password"
              aria-label="Long-lived access token"
              placeholder={connection ? "New token (leave empty to keep the current one)" : "Long-lived access token"}
              autoComplete="off"
              value={ha.token}
              onChange={(e) => ha.setToken(e.target.value)}
              disabled={busy}
            />
            {connection && <p className="px-1 text-xs text-muted-foreground">{HOME_ASSISTANT_HELP}</p>}
            <div className="flex gap-2">
              <Button disabled={!ha.canConnect} onClick={() => void ha.connect()}>
                {busy ? "Connecting…" : connection ? "Save" : "Connect"}
              </Button>
              {editing && (
                <Button variant="ghost" disabled={busy} onClick={ha.cancelEdit}>
                  Cancel
                </Button>
              )}
            </div>
          </div>
        )}
        {owner && !status.canStore && !connection && (
          <p className="text-xs text-muted-foreground">This server isn&apos;t set up to store tokens yet (HOUSEHOLD_KEYS_SECRET).</p>
        )}
        {ha.error && <p className="text-xs text-destructive">{ha.error}</p>}

        {owner && connection && tools && tools.length > 0 && (
          <div className="space-y-1.5">
            <p className="px-1 text-xs text-muted-foreground">Tools the assistant may use</p>
            <SettingsInset>
              {tools.map((t) => (
                <SettingsSwitchRow
                  key={t.name}
                  title={homeAssistantToolLabel(t.name)}
                  description={t.kind === "read" ? "Looks things up" : "Changes things in your home"}
                  checked={homeAssistantToolAllowed(t.name, connection.allowedTools)}
                  onChange={(on) => ha.toggleTool(t.name, on)}
                />
              ))}
            </SettingsInset>
          </div>
        )}
      </div>
    </SettingsPanel>
  );
}
