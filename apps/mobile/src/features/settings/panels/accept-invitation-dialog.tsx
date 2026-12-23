// The phone's accept dialog (web: apps/web/src/components/accept-invitation-dialog.tsx),
// on @homeup/ui's BottomSheet. Its words and its action are core's useAcceptInvitation.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { ArrowRightLeft, Trash2 } from '@homeup/ui/src/icons';
import { Text, BottomSheet, Button } from '@homeup/ui';
import { useAcceptInvitation, type GroupInvitation } from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { getCurrentSupabaseClient } from '@/lib/supabase-client';

export interface AcceptInvitationDialogProps {
  invitation: GroupInvitation;
  onAccept?: () => void;
  onDecline?: () => void;
}

export function AcceptInvitationDialog({ invitation, onAccept, onDecline }: AcceptInvitationDialogProps) {
  const [error, setError] = React.useState<string | null>(null);
  const { group, refresh } = useDataCache();
  const { target, lede, choices, busy, accept } = useAcceptInvitation(getCurrentSupabaseClient(), invitation, group?.id);

  const handleAccept = async (keep: boolean) => {
    setError(null);
    if (!(await accept(keep))) {
      setError('Could not accept the invitation. Try again.');
      return;
    }
    await refresh();
    onAccept?.();
  };

  return (
    <BottomSheet open onOpenChange={(open) => { if (!open) onDecline?.(); }}>
      <View className="gap-4 px-4 pb-2 pt-1">
        <View className="gap-1">
          <Text className="font-heading text-title font-semibold text-foreground">Join {target}</Text>
          <Text className="text-body text-muted-foreground">{lede}</Text>
        </View>

        <View className="gap-3">
          {choices.map(({ keep, label, body }) => (
            <Pressable
              key={label}
              disabled={busy}
              onPress={() => handleAccept(keep)}
              className={
                keep
                  ? 'rounded-lg border border-primary/30 bg-primary/5 p-3 disabled:opacity-50'
                  : 'rounded-lg border border-destructive/30 bg-destructive/5 p-3 disabled:opacity-50'
              }
              accessibilityRole="button"
            >
              <View className="flex-row items-center gap-2">
                {keep ? <ArrowRightLeft size={16} className="text-primary" /> : <Trash2 size={16} className="text-destructive" />}
                <Text className="text-sm font-medium text-foreground">{label}</Text>
              </View>
              <Text className="mt-1 text-xs text-muted-foreground">{body}</Text>
            </Pressable>
          ))}
        </View>

        {error && <Text className="text-xs text-destructive">{error}</Text>}

        <Button variant="outline" onPress={() => onDecline?.()} disabled={busy}>
          Cancel
        </Button>
      </View>
    </BottomSheet>
  );
}
