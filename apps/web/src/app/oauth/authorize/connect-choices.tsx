"use client";

import { useState, type ReactNode } from "react";
import type { AppAccess } from "@homeup/core";
import { AppAccessChoices } from "@/components/app-access-choices";
import { SettingsLabel } from "@/components/settings-panel";
import { Button } from "@/components/ui/button";

/**
 * The part of the connect form a person answers: what the app may do, then
 * Allow or Cancel. Nothing is chosen at the start and Allow stays off until
 * something is, so no app gets access by accident (Guy's pick, Dec 23 2026).
 */
export function ConnectChoices({ children }: { children?: ReactNode }) {
  const [access, setAccess] = useState<AppAccess | null>(null);
  return (
    <>
      <div className="space-y-1.5">
        <SettingsLabel>What can it do?</SettingsLabel>
        <AppAccessChoices value={access} onChange={setAccess} />
      </div>
      {access && <input type="hidden" name="access" value={access} />}
      {children}
      <div className="flex items-center gap-2">
        <Button type="submit" name="decision" value="allow" size="lg" className="px-4" disabled={!access}>
          Allow
        </Button>
        <Button type="submit" name="decision" value="deny" size="lg" variant="ghost" className="px-4">
          Cancel
        </Button>
      </div>
    </>
  );
}
