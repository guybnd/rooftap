"use client";

import { useState } from "react";
import { ArrowRight, Loader2, Sparkles } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// One line to tell Rooftap something about what is on screen, with a send
// button (HOUP-1056, the Filed card's "Tell Rooftap what to do with it").
// Enter sends; the line clears once the ask is on its way, and stays put
// while an ask is still being answered.
export function AskLine({
  placeholder,
  busy = false,
  onAsk,
  className,
}: {
  placeholder: string;
  busy?: boolean;
  onAsk: (text: string) => void;
  className?: string;
}) {
  const [text, setText] = useState("");
  const send = () => {
    const words = text.trim();
    if (!words || busy) return;
    onAsk(words);
    setText("");
  };
  return (
    <form
      data-slot="ask-line"
      className={cn("flex items-center gap-2", className)}
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <label className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-[14px] border-2 border-input bg-background px-3 focus-within:border-ring">
        <Sparkles aria-hidden data-ask-spark className="size-[15px] flex-none" />
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
          maxLength={1000}
          className="min-w-0 flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-muted-foreground"
        />
      </label>
      <Button type="submit" size="icon" aria-label="Send" disabled={busy} className="size-10 flex-none rounded-[14px]">
        {busy ? <Loader2 aria-hidden className="animate-spin" /> : <ArrowRight aria-hidden />}
      </Button>
    </form>
  );
}
