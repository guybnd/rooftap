"use client";

import { SIGN_OUT_EVERYWHERE_ROW, SIGN_OUT_ROW, signOutOtherDevices } from "@homeup/core";
import { signOutHere } from "@/components/sign-out-form";
import { LogOut } from "@/components/ui/icons";
import { ListGroup, ListItem, ListItemContent, ListItemLeading, ListItemMeta, ListItemTitle } from "@/components/ui/list-item";
import { createClient } from "@/lib/supabase/client";

/** Settings > About: sign out here, or everywhere for a lost device. Native twin: SignOutRow in the phone's server-settings.tsx. */
export function SignOutSettings() {
  const everywhere = async () => {
    if (await signOutOtherDevices(createClient())) signOutHere();
  };
  return (
    <ListGroup>
      <ListItem onClick={signOutHere}>
        <ListItemLeading>
          <LogOut className="size-4 text-destructive" />
        </ListItemLeading>
        <ListItemContent>
          <ListItemTitle className="text-destructive">{SIGN_OUT_ROW.title}</ListItemTitle>
        </ListItemContent>
      </ListItem>
      <ListItem onClick={everywhere}>
        <ListItemLeading>
          <LogOut className="size-4 text-destructive" />
        </ListItemLeading>
        <ListItemContent>
          <ListItemTitle className="text-destructive">{SIGN_OUT_EVERYWHERE_ROW.title}</ListItemTitle>
          <ListItemMeta>{SIGN_OUT_EVERYWHERE_ROW.meta}</ListItemMeta>
        </ListItemContent>
      </ListItem>
    </ListGroup>
  );
}
