"use client";

// HOUP-436: Settings > Integrations & keys > AI keys. The household's own
// AI keys: with one, receipts, recipes, listings, events and the assistant
// run on it with no monthly limit and nothing charged to the server. Members
// see which providers have a key (last four characters only); owners add and
// remove them. Native twin: apps/mobile/src/features/settings/panels/household-ai-keys.tsx.
import { api } from "@/lib/api-client";
import { Sparkles } from "@/components/ui/icons";
import { AI_KEY_PROVIDER_META, aiKeysUsageLine, householdAiKeysDescription, useHouseholdAiKeys } from "@homeup/core";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SettingsInset, SettingsPanel } from "@/components/settings-panel";

export function HouseholdAiKeys() {
  const keys = useHouseholdAiKeys(api);
  const { status, canAdd, busy, rowError } = keys;
  if (keys.hidden) return null;

  return (
    <SettingsPanel icon={Sparkles} title="Household AI keys" description={householdAiKeysDescription(status)}>
      {!keys.supported ? (
        <p className="text-sm text-muted-foreground">Update your server to use your household&apos;s own AI key.</p>
      ) : keys.failed ? (
        <p className="text-sm text-muted-foreground">Couldn&apos;t load your AI keys. Check your connection and try again.</p>
      ) : !status ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground tabular-nums">{aiKeysUsageLine(status)}</p>
          <SettingsInset>
            {keys.providers.map((provider) => {
              const meta = AI_KEY_PROVIDER_META[provider];
              const saved = status.keys.find((k) => k.provider === provider);
              const draft = keys.drafts[provider]?.trim() ?? "";
              return (
                <div key={provider} className="space-y-2 px-3.5 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{meta.label}</p>
                      <p className="text-xs text-muted-foreground">
                        {saved ? `Key ending ${saved.last4}` : "No key"}
                        {canAdd && !saved && (
                          <>
                            {" · "}
                            <a href={meta.keyUrl} target="_blank" rel="noreferrer" className="text-primary underline-offset-2 hover:underline">
                              Get a key
                            </a>
                          </>
                        )}
                      </p>
                    </div>
                    {status.isOwner && saved && (
                      <Button size="lg" variant="ghost" onClick={() => void keys.remove(provider)} disabled={busy === provider}>
                        Remove
                      </Button>
                    )}
                  </div>
                  {canAdd && status.canStore && (
                    <div className="flex items-center gap-2">
                      <Input
                        type="password"
                        className="h-9"
                        aria-label={`${meta.label} key`}
                        placeholder={saved ? "Replace key" : "Paste key"}
                        value={keys.drafts[provider] ?? ""}
                        onChange={(e) => keys.setDraft(provider, e.target.value)}
                        disabled={busy === provider}
                      />
                      <Button
                        size="lg"
                        variant={draft ? "default" : "outline"}
                        onClick={() => void keys.save(provider)}
                        disabled={busy === provider || !draft}
                      >
                        Save
                      </Button>
                    </div>
                  )}
                  {rowError?.provider === provider && <p className="text-xs text-destructive">{rowError.message}</p>}
                </div>
              );
            })}
          </SettingsInset>
          {canAdd && !status.canStore && (
            <p className="text-xs text-muted-foreground">This server isn&apos;t set up to store household keys yet.</p>
          )}
          {!status.isOwner && <p className="text-xs text-muted-foreground">A household owner can add or remove keys.</p>}
        </>
      )}
    </SettingsPanel>
  );
}
