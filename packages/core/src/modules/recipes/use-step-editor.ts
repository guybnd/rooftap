'use client';

// The state behind editing steps on a recipe's Steps tab, shared by web and
// phone: which step is open, which timer is being set, the paste box, and
// Undo after a delete or a paste. Every change saves at once through `save`.

import { useRef, useState } from 'react';
import type { RecipeStep, RecipeStepTimer } from '../../types';
import {
  insertSteps,
  moveStep,
  removeStep,
  restoreStep,
  setStepText,
  setStepTimer,
  splitPastedMethod,
  splitStep,
  toggleTimeMark,
  type StepTimeMark,
} from './step-edit';

export interface StepEditorToast {
  /** A line with an Undo button. */
  undo: (message: string, onUndo: () => void) => void;
}

export interface StepEditor {
  /** The open step; `steps.length` is a new step being typed at the end. */
  editing: number | null;
  /** The timer being set: a step and a timer index (past the end for a new one). */
  timer: { step: number; index: number } | null;
  pasting: boolean;
  edit: (index: number) => void;
  addAtEnd: () => void;
  /** Saves the open step's text and closes it. */
  done: (index: number, text: string) => void;
  /** Return in the field: saves, splits at the cursor and opens the next step. */
  split: (index: number, text: string, cursor: number) => void;
  /** Text with several lines dropped into a field becomes several steps. */
  pasteInto: (index: number, text: string) => void;
  remove: (index: number) => void;
  move: (from: number, to: number) => void;
  toggleTime: (index: number, mark: StepTimeMark) => void;
  openTimer: (step: number, index: number) => void;
  saveTimer: (timer: RecipeStepTimer | null) => void;
  /** Changes or removes one timer straight away (a chip's remove cross). */
  saveTimerAt: (step: number, index: number, timer: RecipeStepTimer | null) => void;
  closeTimer: () => void;
  setPasting: (open: boolean) => void;
  /** Adds a pasted method at the end. Returns how many steps it added. */
  paste: (text: string) => number;
}

function stepCount(n: number): string {
  return n === 1 ? '1 step' : `${n} steps`;
}

export function useStepEditor(steps: RecipeStep[], save: (next: RecipeStep[]) => void, toast: StepEditorToast): StepEditor {
  const [editing, setEditing] = useState<number | null>(null);
  const [timer, setTimer] = useState<{ step: number; index: number } | null>(null);
  const [pasting, setPasting] = useState(false);
  // Several changes can land before the store re-renders us (a split, then
  // the next step's text): always build on the newest steps.
  const latest = useRef(steps);
  latest.current = steps;
  const commit = (next: RecipeStep[]) => {
    latest.current = next;
    save(next);
  };

  const writeText = (index: number, text: string) => {
    const cur = latest.current;
    if (index >= cur.length) {
      if (text.trim()) commit(insertSteps(cur, cur.length, [text]));
    } else if (text !== cur[index].text) {
      commit(setStepText(cur, index, text));
    }
  };

  const addSeveral = (index: number, texts: string[]) => {
    const before = latest.current;
    const at = Math.min(index, before.length);
    const base = at < before.length ? removeStep(before, at) : before;
    const next = insertSteps(base, at, texts);
    commit(next);
    const added = next.length - base.length;
    toast.undo(`${stepCount(added)} added`, () => commit(before));
    return added;
  };

  return {
    editing,
    timer,
    pasting,
    edit: (index) => {
      setTimer(null);
      setEditing(index);
    },
    addAtEnd: () => {
      setTimer(null);
      setEditing(latest.current.length);
    },
    done: (index, text) => {
      writeText(index, text);
      setEditing(null);
    },
    split: (index, text, cursor) => {
      const cur = latest.current;
      if (index >= cur.length) {
        // Typing new steps at the end: Return adds this one and opens the next.
        if (!text.trim()) return setEditing(null);
        commit(insertSteps(cur, cur.length, [text]));
        setEditing(cur.length + 1);
        return;
      }
      const next = splitStep(cur, index, text, cursor);
      commit(next);
      if (next.length > cur.length) return setEditing(index + 1);
      // Return at the end of the last step carries on with a new one.
      const atEnd = !text.slice(cursor).trim();
      setEditing(atEnd && index === cur.length - 1 ? next.length : null);
    },
    pasteInto: (index, text) => {
      const texts = splitPastedMethod(text);
      if (texts.length < 2) return;
      addSeveral(index, texts);
      setEditing(null);
    },
    remove: (index) => {
      const cur = latest.current;
      setEditing(null);
      setTimer(null);
      if (index >= cur.length) return;
      const removed = cur[index];
      commit(removeStep(cur, index));
      toast.undo(`Step ${index + 1} deleted`, () => commit(restoreStep(latest.current, index, removed)));
    },
    move: (from, to) => commit(moveStep(latest.current, from, to)),
    toggleTime: (index, mark) => commit(toggleTimeMark(latest.current, index, mark)),
    openTimer: (step, index) => setTimer({ step, index }),
    saveTimer: (t) => {
      if (timer) commit(setStepTimer(latest.current, timer.step, timer.index, t));
      setTimer(null);
    },
    saveTimerAt: (step, index, t) => {
      commit(setStepTimer(latest.current, step, index, t));
      setTimer(null);
    },
    closeTimer: () => setTimer(null),
    setPasting,
    paste: (text) => {
      const texts = splitPastedMethod(text);
      if (texts.length === 0) return 0;
      setPasting(false);
      setEditing(null);
      return addSeveral(latest.current.length, texts);
    },
  };
}
