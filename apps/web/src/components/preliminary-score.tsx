"use client";

import {
  averageScoreText,
  preliminaryScoreSummary,
  scoreToneClass,
  useMyPreliminaryScore,
  type PreliminaryScorePillProps,
  type ScoreStarsProps,
  type PreliminaryScoreInputProps,
  type PreliminaryScoreDetailProps,
} from '@homeup/core';
import { useState } from "react";
import { Star } from "@/components/ui/icons";
import { createClient } from "@/lib/supabase/client";
import { useDataCache } from "@/lib/data-cache";
import { cn } from "@/lib/utils";

// H2: the average is a state, so its hue tints the value and star only, never
// a filled block. Mirrors apps/mobile/src/features/homesearch/preliminary-score.tsx.
export function PreliminaryScorePill({ averageScore, count, overlay = false }: PreliminaryScorePillProps) {
  const display = averageScoreText(averageScore);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full text-sm font-semibold tabular-nums",
        overlay && "bg-background/85 px-2.5 py-1 shadow-sm backdrop-blur-sm"
      )}
      title={`Average of ${count} rating${count !== 1 ? "s" : ""}`}
    >
      <Star className={cn("h-3.5 w-3.5 fill-current", scoreToneClass(averageScore))} />
      <span className={scoreToneClass(averageScore)}>{display}</span>
      <span className="text-xs font-medium text-muted-foreground">/10</span>
      {count > 1 && (
        <span className="text-xs font-medium text-muted-foreground">({count})</span>
      )}
    </span>
  );
}

function ScoreStars({ value, onChange, disabled, max = 10 }: ScoreStarsProps) {
  const [hovered, setHovered] = useState<number | null>(null);

  return (
    <div
      className="inline-flex items-center gap-0.5"
      onMouseLeave={() => setHovered(null)}
    >
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => {
        const filled = hovered !== null ? n <= hovered : value !== null && n <= value;
        return (
          <button
            key={n}
            type="button"
            disabled={disabled}
            onMouseEnter={() => setHovered(n)}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onChange(n === value ? null : n);
            }}
            className={cn(
              "p-1 -m-0.5 transition-colors",
              filled ? "text-warning" : "text-muted-foreground/30 hover:text-warning/50",
              disabled && "opacity-50 pointer-events-none"
            )}
            aria-label={`Rate ${n} out of ${max}`}
          >
            <Star className={cn("h-4 w-4", filled && "fill-current")} />
          </button>
        );
      })}
      {value !== null && (
        <span className={cn("ml-2 text-sm font-semibold tabular-nums", scoreToneClass(value))}>
          {value}/10
        </span>
      )}
    </div>
  );
}

interface UserScoreRowProps {
  name: string;
  avatar?: string | null;
  score: number;
  isCurrentUser?: boolean;
}

function UserScoreRow({ name, avatar, score, isCurrentUser }: UserScoreRowProps) {
  return (
    <div className="flex items-center gap-2">
      {avatar ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={avatar} alt="" className="h-5 w-5 rounded-full object-cover" />
      ) : (
        <span className="h-5 w-5 rounded-full bg-muted flex items-center justify-center text-[10px] font-medium text-muted-foreground uppercase">
          {name.charAt(0)}
        </span>
      )}
      <span className="text-sm text-muted-foreground flex-1 truncate">
        {name}{isCurrentUser && " (you)"}
      </span>
      <span className={cn("text-sm font-semibold tabular-nums", scoreToneClass(score))}>
        {score}/10
      </span>
    </div>
  );
}

export function PreliminaryScoreInput({ apartmentId, scores }: PreliminaryScoreInputProps) {
  const { refresh, currentUserId } = useDataCache();
  const mine = useMyPreliminaryScore({ apartmentId, scores, currentUserId, getClient: createClient, refresh });
  return (
    <div onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}>
      <ScoreStars value={mine.value} onChange={mine.rate} disabled={mine.saving} />
    </div>
  );
}

export function PreliminaryScoreDetail({ apartmentId, scores }: PreliminaryScoreDetailProps) {
  const { currentUserId, memberProfiles } = useDataCache();
  const { average, others } = preliminaryScoreSummary(scores, currentUserId, memberProfiles);

  return (
    <div className="rounded-3xl border border-border/60 bg-card p-4 shadow-[var(--card-shadow)] space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-heading text-base font-semibold flex items-center gap-1.5">
          <Star className="h-4 w-4 text-muted-foreground" />
          Preliminary score
        </h3>
        {average !== null && (
          <PreliminaryScorePill averageScore={average} count={scores.length} />
        )}
      </div>

      <div>
        <label className="text-xs text-muted-foreground mb-1.5 block">Your rating</label>
        <PreliminaryScoreInput apartmentId={apartmentId} scores={scores} />
      </div>

      {others.length > 0 && (
        <div className="border-t border-border/60 pt-3 space-y-2">
          <span className="text-xs text-muted-foreground">Group ratings</span>
          {others.map((s) => (
            <UserScoreRow key={s.id} name={s.name} avatar={s.avatar} score={s.score} />
          ))}
        </div>
      )}
    </div>
  );
}
