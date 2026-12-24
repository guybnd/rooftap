"use client";

// "Ask Rooftap: <what you typed>" under a search field (HOUP-1133, Guy's pick
// ask A of Dec 23 2026): the words go to the Assistant. One bright row over
// the results. Phone twin: AskRow in @homeup/ui.
import { ACCENT_WASH, isPopTheme } from "@homeup/core";
import { useTheme } from "@/components/theme-provider";
import { ChevronRight, Sparkles } from "@/components/ui/icons";
import { stickerAttrs } from "@/components/ui/sticker";
import { cn } from "@/lib/utils";

/** `onClear` empties the field: asked words are not a search, and left there the page says that nothing matches. */
export function AskRow({ text, onAsk, onClear, className }: { text: string; onAsk: (text: string) => void; onClear: () => void; className?: string }) {
  const pop = isPopTheme(useTheme().theme);
  const words = text.trim();
  if (!words) return null;
  const ask = () => {
    onAsk(words);
    onClear();
  };
  const box = cn("flex min-h-[46px] w-full items-center gap-[11px] rounded-[16px_19px_15px_18px] px-3 py-2.5 text-left text-[14.5px] font-semibold", className);
  return (
    <button
      type="button"
      data-slot="ask-row"
      onClick={ask}
      {...(pop ? stickerAttrs({ drop: "l" }, box) : { className: cn(box, ACCENT_WASH.box, ACCENT_WASH.text, "hover:bg-primary/20") })}
    >
      <Sparkles aria-hidden className="size-[19px] shrink-0" />
      <span className="min-w-0 flex-1 truncate">Ask Rooftap: {words}</span>
      <ChevronRight aria-hidden className="size-[19px] shrink-0" />
    </button>
  );
}
