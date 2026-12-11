'use client';
// The time a TimePicker shows, shared by the phone and web pickers (HOUP-726).
//
// - The time lives in React state: each drum move builds on the one before.
//   A ref read on the phone went stale, so a flick of the hours after a drag
//   of the minutes put the minutes back.
// - Each new time is reported once.
// - A value from outside wins, except an echo: a time this picker sent
//   earlier, but not last. A parent that saves a while after a move and then
//   reloads hands back an older time after a newer move, and that put the
//   drums back for a moment (morning summary, recheck 3). Only for a short
//   while after the last send: later an older time is a real change.
import * as React from 'react';
import { isStaleTimeEcho, moveTimeDrum } from './picker-look';

export function usePickerTime(value: string, onChange: (value: string) => void) {
  const [time, setTime] = React.useState(value);
  const told = React.useRef(value);
  const sent = React.useRef<{ t: string; at: number }[]>([]);
  React.useEffect(() => {
    if (isStaleTimeEcho(value, sent.current, Date.now())) return;
    const last = sent.current[sent.current.length - 1];
    if (!last || last.t.slice(0, 5) !== value.slice(0, 5)) sent.current = [];
    told.current = value;
    setTime((t) => (t.slice(0, 5) === value.slice(0, 5) ? t : value));
  }, [value]);
  const report = React.useRef(onChange);
  report.current = onChange;
  React.useEffect(() => {
    if (time.slice(0, 5) === told.current.slice(0, 5)) return;
    told.current = time;
    sent.current = [...sent.current.slice(-7), { t: time, at: Date.now() }];
    report.current(time);
  }, [time]);
  const move = React.useCallback((drum: 'hour' | 'minute' | 'period', i: number) => {
    setTime((t) => moveTimeDrum(t, drum, i));
  }, []);
  const pick = React.useCallback((t: string) => setTime(t.slice(0, 5)), []);
  return { time, move, pick };
}
