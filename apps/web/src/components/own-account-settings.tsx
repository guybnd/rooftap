"use client";

import { useOwnAccount } from "@homeup/core";
import { ItemFormSheet } from "@/components/ui/item-form-sheet";
import { KeyRound, User } from "@/components/ui/icons";
import { Input } from "@/components/ui/input";
import { SettingsActionRow } from "@/components/settings-panel";
import { useDataCache } from "@/lib/data-cache";
import { appEnv } from "@/lib/env";
import { createClient } from "@/lib/supabase/client";
import { toast } from "@/lib/toast";

/** Your own name and password, first under Settings > You. Native twin: own-account-settings.tsx in the phone's settings panels. */
export function OwnAccountSettings() {
  const { currentUserId, memberProfiles, refresh, isOnline } = useDataCache();
  const account = useOwnAccount({
    client: createClient,
    server: async () => ({ url: appEnv.NEXT_PUBLIC_SUPABASE_URL!, anonKey: appEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY! }),
    name: (currentUserId && memberProfiles[currentUserId]?.name) || null,
    refresh,
    say: toast,
  });
  if (!account) return null;
  const { password } = account;
  return (
    <>
      <SettingsActionRow icon={User} title="Name" value={account.name} action="Edit" onPress={account.editName} disabled={!isOnline} />
      {password && (
        <>
          <SettingsActionRow icon={KeyRound} title="Password" action="Change" onPress={() => password.setOpen(true)} disabled={!isOnline} />
          <ItemFormSheet
            isOpen={password.open}
            onClose={() => password.setOpen(false)}
            title="Change password"
            submitLabel="Save password"
            onSubmit={password.save}
            canSubmit={password.canSave}
            saving={password.saving}
          >
            <div className="space-y-3">
              <Input
                type="password"
                autoComplete="current-password"
                placeholder="Current password"
                aria-label="Current password"
                className="h-10"
                value={password.current}
                onChange={(e) => password.setCurrent(e.target.value)}
              />
              <Input
                type="password"
                autoComplete="new-password"
                placeholder="New password"
                aria-label="New password"
                className="h-10"
                value={password.next}
                onChange={(e) => password.setNext(e.target.value)}
              />
              {password.error ? (
                <p role="alert" className="text-sm text-destructive">{password.error}</p>
              ) : (
                <p className="text-sm text-muted-foreground">Your other devices are signed out. This one stays signed in.</p>
              )}
            </div>
          </ItemFormSheet>
        </>
      )}
    </>
  );
}
