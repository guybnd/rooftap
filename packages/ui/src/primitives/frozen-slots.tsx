// Animated views that React never draws again (stack swipe, Dec 21 2026).
//
// On Android this app runs Reanimated with ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS on and the hand-back
// of settled props to React off (reanimated-settled.ts, HOUP-915). Opacity, transform, zIndex and
// colours are then put on the native view directly, and React never learns them. When React draws such
// a view again (its parent re-rendered and handed it new props, such as new children), the view goes
// back to its animated style's FIRST answer. On a phone that showed as a blank or wrong card for good
// (Dec 7 2026), and as Home's card stack going back to its first card after every flick (Dec 21 2026).
//
// The cure: the animated views are made once, as a frozen element (useMemo), so React never re-renders
// them, and what changes inside them (an item's words and colours) comes in through named slots read
// from context. React updates a slot's content without touching the animated views around it.
//
//   const tree = React.useMemo(() => (
//     <Animated.View style={moveStyle}>
//       <Slot name="face" />
//     </Animated.View>
//   ), [moveStyle]);
//   return <FrozenSlots value={{ face: <Card item={item} /> }}>{tree}</FrozenSlots>;
import * as React from 'react';

export type SlotMap = Readonly<Record<string, React.ReactNode>>;

const SlotContext = React.createContext<SlotMap | null>(null);

/** Gives the frozen tree under it what each of its slots shows now. */
export function FrozenSlots({ value, children }: { value: SlotMap; children: React.ReactNode }) {
  return <SlotContext.Provider value={value}>{children}</SlotContext.Provider>;
}

/** One place in a frozen tree whose content React may change. */
export function Slot({ name }: { name: string }) {
  const slots = React.useContext(SlotContext);
  return <>{slots?.[name] ?? null}</>;
}
