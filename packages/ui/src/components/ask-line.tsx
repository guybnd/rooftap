// One line to tell Rooftap something about what is on screen, with a send
// button (HOUP-1056, the Filed card's "Tell Rooftap what to do with it"): the
// phone twin of apps/web components/ui/ask-line.tsx. Return sends; the line
// clears and the keyboard closes once the ask is on its way, and it waits while one is being answered.
import * as React from 'react';
import { ActivityIndicator, Keyboard, View } from 'react-native';
import { cn } from '../lib/cn';
import { ArrowRight, Sparkles } from '../icons';
import { Button } from './button';
import { Input } from './input';
import { useThemeMaterial } from '../theme/theme-provider';

export function AskLine({ placeholder, busy = false, onAsk, className }: { placeholder: string; busy?: boolean; onAsk: (text: string) => void; className?: string }) {
  const [text, setText] = React.useState('');
  // Pop: the send button is the mock's square in the theme's primary, not the
  // round lemon sticker (web twin: globals.css, data-slot "ask-line").
  const { pop, sketchPrimary } = useThemeMaterial();
  const sendStyle = React.useMemo(() => (pop ? { borderRadius: 14, ...(busy ? null : { backgroundColor: sketchPrimary }) } : undefined), [pop, busy, sketchPrimary]);
  const send = () => {
    const words = text.trim();
    if (!words || busy) return;
    onAsk(words);
    setText('');
    // The answer shows under the line, where the keyboard is.
    Keyboard.dismiss();
  };
  return (
    <View className={cn('flex-row items-center gap-2', className)}>
      <View className="h-10 min-w-0 flex-1 flex-row items-center gap-2 rounded-[14px] border-2 border-input bg-background px-3">
        <Sparkles size={15} className="text-primary" />
        <Input
          value={text}
          onChangeText={setText}
          placeholder={placeholder}
          accessibilityLabel={placeholder}
          maxLength={1000}
          returnKeyType="send"
          submitBehavior="submit"
          onSubmitEditing={send}
          className="h-9 min-w-0 flex-1 border-0 px-0 py-0 text-[13.5px]"
        />
      </View>
      <Button size="icon" accessibilityLabel="Send" disabled={busy} onPress={send} style={sendStyle} className="h-10 w-10 rounded-[14px]">
        {busy ? <ActivityIndicator size="small" /> : <ArrowRight size={16} className="text-primary-foreground" />}
      </Button>
    </View>
  );
}
