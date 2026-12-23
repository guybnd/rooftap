"use client";

// Settings > Integrations & keys > Feedback (server operators only): what
// people sent the Rooftap team through the Assistant, and crash reports from
// the error screen. New first; marking one done moves it under Done. On a
// self-hosted server the operator also decides here, once, whether crash
// reports go on to the Rooftap team. Native twin:
// apps/mobile/src/features/settings/panels/feedback-inbox.tsx.

import { api } from "@/lib/api-client";
import { MessageSquareText } from "@/components/ui/icons";
import {
  CRASH_SHARE_QUESTION,
  crashUpstreamIssueUrl,
  feedbackInboxDescription,
  feedbackItemMeta,
  offersUpstreamReport,
  useFeedbackInbox,
  type FeedbackItem,
} from "@homeup/core";
import { Button } from "@/components/ui/button";
import { SettingsInset, SettingsLabel, SettingsPanel, SettingsSwitchRow } from "@/components/settings-panel";

function Row({ item, upstream, busy, onToggle }: { item: FeedbackItem; upstream: boolean; busy: boolean; onToggle: () => void }) {
  return (
    <div className="space-y-1.5 px-3.5 py-3">
      <p className={item.kind === "crash" ? "whitespace-pre-wrap font-mono text-xs" : "whitespace-pre-wrap text-sm"}>{item.message}</p>
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 truncate text-xs text-muted-foreground">
          {feedbackItemMeta(item)}
          {item.issueUrl && (
            <>
              {" · "}
              <a href={item.issueUrl} target="_blank" rel="noreferrer" className="underline-offset-2 hover:underline">
                Issue
              </a>
            </>
          )}
          {upstream && (
            <>
              {" · "}
              <a href={crashUpstreamIssueUrl(item.message)} target="_blank" rel="noreferrer" className="underline-offset-2 hover:underline">
                Report upstream
              </a>
            </>
          )}
        </p>
        <Button variant="ghost" size="sm" disabled={busy} onClick={onToggle}>
          {item.done ? "Reopen" : "Done"}
        </Button>
      </div>
    </div>
  );
}

export function FeedbackInbox() {
  const { inbox, open, done, busy, share, toggle } = useFeedbackInbox(api);
  if (!inbox) return null;

  return (
    <SettingsPanel
      icon={MessageSquareText}
      title="Feedback"
      description={feedbackInboxDescription(inbox)}
    >
      {inbox.crashSharing === "ask" && (
        <SettingsInset className="mb-4 space-y-2 p-3.5">
          <p className="text-sm font-medium">{CRASH_SHARE_QUESTION.title}</p>
          <p className="text-xs text-muted-foreground">{CRASH_SHARE_QUESTION.body}</p>
          <div className="flex gap-2 pt-1">
            <Button size="sm" disabled={busy === "sharing"} onClick={() => share("share")}>
              {CRASH_SHARE_QUESTION.share}
            </Button>
            <Button size="sm" variant="outline" disabled={busy === "sharing"} onClick={() => share("off")}>
              {CRASH_SHARE_QUESTION.keep}
            </Button>
          </div>
        </SettingsInset>
      )}
      {(inbox.crashSharing === "share" || inbox.crashSharing === "off") && !inbox.crashSharingFixed && (
        <SettingsInset className="mb-4">
          <SettingsSwitchRow
            title="Share crash reports with the Rooftap team"
            description="Without names, households or items."
            checked={inbox.crashSharing === "share"}
            disabled={busy === "sharing"}
            onChange={(on) => share(on ? "share" : "off")}
          />
        </SettingsInset>
      )}
      {inbox.items.length === 0 ? (
        <p className="px-1 text-sm text-muted-foreground">No feedback yet.</p>
      ) : (
        <div className="space-y-4">
          {open.length > 0 && (
            <div className="space-y-2">
              <SettingsLabel>New</SettingsLabel>
              <SettingsInset>
                {open.map((item) => (
                  <Row
                    key={item.id}
                    item={item}
                    upstream={offersUpstreamReport(inbox, item)}
                    busy={busy === item.id}
                    onToggle={() => toggle(item)}
                  />
                ))}
              </SettingsInset>
            </div>
          )}
          {done.length > 0 && (
            <div className="space-y-2">
              <SettingsLabel>Done</SettingsLabel>
              <SettingsInset>
                {done.map((item) => (
                  <Row
                    key={item.id}
                    item={item}
                    upstream={offersUpstreamReport(inbox, item)}
                    busy={busy === item.id}
                    onToggle={() => toggle(item)}
                  />
                ))}
              </SettingsInset>
            </div>
          )}
        </div>
      )}
    </SettingsPanel>
  );
}
