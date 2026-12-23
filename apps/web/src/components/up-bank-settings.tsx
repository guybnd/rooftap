"use client";

// Up Bank connector: Settings > Connectors > Up Bank. Each person connects their own
// Up account with a personal access token from api.up.com.au, and chooses
// what the household sees: nothing, only their joint accounts, or everything. The token never comes back from
// the server, only its last four characters. Disconnecting removes every
// transaction read from Up. One primary action (PC).
// Native twin: apps/mobile/src/features/settings/panels/up-bank-settings.tsx.

import { Landmark } from "@/components/ui/icons";
import {
  AUTO_COSTS_HELP,
  UP_BANK_CONNECTED_HELP,
  UP_BANK_DIGEST_HELP,
  UP_BANK_NOT_ALLOWED,
  UP_BANK_OLD_SERVER,
  UP_BANK_HELP,
  BANK_SHARE_CHOICES,
  timeAgo,
  useUpBankSettings,
} from "@homeup/core";
import { upBankApi } from "@/lib/up-bank-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SettingsChoiceRow, SettingsInset, SettingsPanel, SettingsSwitchRow } from "@/components/settings-panel";

export function UpBankSettings() {
  const up = useUpBankSettings(upBankApi);
  const { status, connection, busy, editing } = up;
  if (!up.supported) {
    return <SettingsPanel icon={Landmark} title="Up Bank" description={UP_BANK_OLD_SERVER} />;
  }
  if (!status) return null;
  const synced = timeAgo(connection?.lastSyncedAt);

  return (
    <SettingsPanel
      icon={Landmark}
      title="Up Bank"
      description={
        !status.allowed
          ? UP_BANK_NOT_ALLOWED
          : connection
            ? UP_BANK_CONNECTED_HELP
            : UP_BANK_HELP
      }
    >
      <div className="space-y-3">
        {connection && (
          <SettingsInset>
            <div className="flex min-h-[52px] items-center gap-3 px-3.5 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-foreground">Connected</p>
                <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                  Token ending {connection.last4} · {connection.live ? "live" : synced ? `read ${synced.toLowerCase()}` : "not read yet"}
                </p>
              </div>
              {status.allowed && !editing && (
                <Button variant="ghost" disabled={busy} onClick={() => up.setEditing(true)}>
                  Change
                </Button>
              )}
              <Button variant="ghost" disabled={busy} onClick={() => void up.disconnect()}>
                Disconnect
              </Button>
            </div>
            {up.modes ? (
              BANK_SHARE_CHOICES.map((c) => (
                <SettingsChoiceRow
                  key={c.mode}
                  selected={up.shareMode === c.mode}
                  onSelect={() => up.setShareMode(c.mode)}
                  title={c.title}
                  description={c.description}
                  disabled={!status.allowed}
                />
              ))
            ) : (
              <SettingsSwitchRow
                title="Share with the household"
                description="Others in your home see your spending, and the assistant can use it when they ask."
                checked={connection.shared}
                disabled={!status.allowed}
                onChange={up.setShared}
              />
            )}
            {up.autoFiling && up.modes && connection.autoCosts !== undefined && (
              <SettingsSwitchRow
                title="File joint payments as costs"
                description={AUTO_COSTS_HELP}
                checked={connection.autoCosts}
                disabled={!status.allowed || (connection.shareMode ?? "none") === "none"}
                onChange={up.setAutoCosts}
              />
            )}
            {up.digest && up.modes && connection.weeklyDigest !== undefined && (
              <SettingsSwitchRow
                title="Weekly money digest"
                description={UP_BANK_DIGEST_HELP}
                checked={connection.weeklyDigest}
                disabled={!status.allowed || (connection.shareMode ?? "none") === "none"}
                onChange={up.setWeeklyDigest}
              />
            )}
          </SettingsInset>
        )}

        {up.showForm && (
          <div className="space-y-2">
            <Input
              type="password"
              aria-label="Up personal access token"
              placeholder={connection ? "New token" : "up:yeah:…"}
              autoComplete="off"
              value={up.token}
              onChange={(e) => up.setToken(e.target.value)}
              disabled={busy}
            />
            {connection && <p className="px-1 text-xs text-muted-foreground">{UP_BANK_HELP}</p>}
            <div className="flex gap-2">
              <Button disabled={busy || !up.token.trim()} onClick={() => void up.connect()}>
                {busy ? "Connecting…" : connection ? "Save" : "Connect"}
              </Button>
              {editing && (
                <Button variant="ghost" disabled={busy} onClick={() => up.setEditing(false)}>
                  Cancel
                </Button>
              )}
            </div>
          </div>
        )}
        {status.allowed && !status.canStore && !connection && (
          <p className="text-xs text-muted-foreground">This server isn&apos;t set up to store tokens yet (HOUSEHOLD_KEYS_SECRET).</p>
        )}
        {up.error && <p className="text-xs text-destructive">{up.error}</p>}
      </div>
    </SettingsPanel>
  );
}
