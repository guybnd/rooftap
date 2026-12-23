"use client";

import { createClient } from "@/lib/supabase/client";
import { useDataCache } from "@/lib/data-cache";
import { useAcceptInvitation, type GroupInvitation } from "@homeup/core";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { ArrowRightLeftIcon, Trash2Icon } from "@/components/ui/icons";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

export function AcceptInvitationDialog({
  invitation,
  open,
  onClose,
}: {
  invitation: GroupInvitation;
  open: boolean;
  onClose: () => void;
}) {
  const { group, refresh } = useDataCache();
  const { target, lede, choices, busy, accept } = useAcceptInvitation(createClient(), invitation, group?.id);

  const handleAccept = async (keep: boolean) => {
    if (!(await accept(keep))) {
      toast.error("Could not accept the invitation. Try again.");
      return;
    }
    toast.success(`You joined ${target}`);
    await refresh();
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Join {target}</DialogTitle>
          <DialogDescription>{lede}</DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-2">
          {choices.map(({ keep, label, body }) => {
            const Icon = keep ? ArrowRightLeftIcon : Trash2Icon;
            return (
              <button
                key={label}
                type="button"
                disabled={busy}
                onClick={() => handleAccept(keep)}
                className={cn(
                  "w-full rounded-lg border p-3 text-left transition-colors disabled:opacity-50",
                  keep ? "border-primary/30 bg-primary/5 hover:bg-primary/10" : "border-destructive/30 bg-destructive/5 hover:bg-destructive/10"
                )}
              >
                <div className="flex items-center gap-2 font-medium text-sm">
                  <Icon className={cn("h-4 w-4", keep ? "text-primary" : "text-destructive")} />
                  {label}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{body}</p>
              </button>
            );
          })}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
