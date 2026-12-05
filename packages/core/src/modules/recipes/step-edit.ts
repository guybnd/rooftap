// Editing a recipe's steps in place, on the recipe's Steps tab (web and
// phone). Every function here is pure: it takes the current steps and gives
// back the next ones, and the screen saves them with `methodFields`.
//
// Timers follow the text. A step whose timers are exactly the ones its text
// names ("auto" timers) gets them found again when its text changes. A step
// whose timers someone set by hand keeps them.

import type { RecipeStep, RecipeStepTimer } from '../../types';
import { detectTimers, findDurations, type StepDuration } from './steps';

const MAX_TIMER_SECONDS = 24 * 60 * 60;

function clean(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function sameTimers(a: readonly RecipeStepTimer[], b: readonly RecipeStepTimer[]): boolean {
  return a.length === b.length && a.every((t, i) => t.seconds === b[i].seconds && t.label === b[i].label);
}

/** Whether a step's timers are just the ones its text names. */
export function hasAutoTimers(step: RecipeStep): boolean {
  return sameTimers(step.timers, detectTimers(step.text));
}

/** A new step from typed or pasted text, with the timers its text names. */
export function newStep(text: string): RecipeStep {
  const t = clean(text);
  return { text: t, timers: detectTimers(t), ingredientIds: [] };
}

/** Changes a step's text. Empty text removes the step. */
export function setStepText(steps: readonly RecipeStep[], index: number, text: string): RecipeStep[] {
  const step = steps[index];
  if (!step) return [...steps];
  const t = clean(text);
  if (!t) return removeStep(steps, index);
  if (t === step.text) return [...steps];
  const next: RecipeStep = {
    ...step,
    text: t,
    // The book's wording no longer matches what the person wrote.
    original: null,
    timers: hasAutoTimers(step) ? detectTimers(t) : step.timers,
  };
  return steps.map((s, i) => (i === index ? next : s));
}

/**
 * Splits a step in two at `at` (a cursor position in `text`, the field's
 * current text). The first part keeps the step's ingredients. An empty
 * second part adds nothing.
 */
export function splitStep(steps: readonly RecipeStep[], index: number, text: string, at: number): RecipeStep[] {
  const step = steps[index];
  if (!step) return [...steps];
  const before = clean(text.slice(0, at));
  const after = clean(text.slice(at));
  if (!after) return setStepText(steps, index, before || text);
  if (!before) return setStepText(steps, index, after);
  const auto = hasAutoTimers(step);
  const first: RecipeStep = {
    ...step,
    text: before,
    original: null,
    timers: auto ? detectTimers(before) : step.timers,
  };
  return [...steps.slice(0, index), first, newStep(after), ...steps.slice(index + 1)];
}

/** Adds steps at a position (the end when `at` is past the last step). Blank lines are skipped. */
export function insertSteps(steps: readonly RecipeStep[], at: number, texts: readonly string[]): RecipeStep[] {
  const added = texts.map(newStep).filter((s) => s.text);
  const pos = Math.max(0, Math.min(steps.length, at));
  return [...steps.slice(0, pos), ...added, ...steps.slice(pos)];
}

export function moveStep(steps: readonly RecipeStep[], from: number, to: number): RecipeStep[] {
  if (from === to || from < 0 || from >= steps.length) return [...steps];
  const next = [...steps];
  const [moved] = next.splice(from, 1);
  next.splice(Math.max(0, Math.min(next.length, to)), 0, moved);
  return next;
}

export function removeStep(steps: readonly RecipeStep[], index: number): RecipeStep[] {
  return steps.filter((_, i) => i !== index);
}

/** Puts a deleted step back where it was (Undo). */
export function restoreStep(steps: readonly RecipeStep[], index: number, step: RecipeStep): RecipeStep[] {
  const pos = Math.max(0, Math.min(steps.length, index));
  return [...steps.slice(0, pos), step, ...steps.slice(pos)];
}

const HEADING = /^(method|instructions|directions|preparation|steps?)\s*:?\s*$/i;
const NUMBERING = /^\s*(?:step\s*\d+\s*[:.)-]?|\d+\s*[.):-]|[-*•·–])\s*/i;

/**
 * A pasted method as one text per step: one per line, with "1.", "Step 2:"
 * and bullets taken off and headings like "Method" left out. A single line
 * numbered inline ("1. Boil. 2. Drain.") is split at its numbers.
 */
export function splitPastedMethod(pasted: string): string[] {
  let lines = pasted
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 1) {
    const parts = lines[0].split(/\s+(?=\d+\s*[.)]\s)/);
    if (parts.length > 1 && /^\d+\s*[.)]\s/.test(parts[0])) lines = parts;
  }
  return lines
    .filter((l) => !HEADING.test(l))
    .map((l) => clean(l.replace(NUMBERING, '')))
    .filter(Boolean);
}

/** True when text looks like more than one step (a pasted method). */
export function looksLikeSeveralSteps(text: string): boolean {
  return splitPastedMethod(text).length > 1;
}

function clampSeconds(seconds: number): number {
  return Math.max(60, Math.min(MAX_TIMER_SECONDS, Math.round(seconds)));
}

/** Changes, adds (`timerIndex` past the end) or removes (`timer` null) one of a step's timers. */
export function setStepTimer(
  steps: readonly RecipeStep[],
  index: number,
  timerIndex: number,
  timer: RecipeStepTimer | null,
): RecipeStep[] {
  const step = steps[index];
  if (!step) return [...steps];
  let timers = [...step.timers];
  if (!timer) timers = timers.filter((_, j) => j !== timerIndex);
  else {
    const t = { label: clean(timer.label) || 'Timer', seconds: clampSeconds(timer.seconds) };
    if (timerIndex >= timers.length) timers.push(t);
    else timers[timerIndex] = t;
  }
  return steps.map((s, i) => (i === index ? { ...s, timers } : s));
}

/** The next value for a timer's − and + buttons: 1 min steps to 10 min, 5 min to an hour, 15 min after. */
export function nudgeTimerSeconds(seconds: number, direction: 1 | -1): number {
  const min = Math.round(seconds / 60);
  const step = (direction > 0 ? min : min - 1) < 10 ? 1 : (direction > 0 ? min : min - 1) < 60 ? 5 : 15;
  const next = direction > 0 ? Math.floor(min / step) * step + step : Math.ceil(min / step) * step - step;
  return clampSeconds(next * 60);
}

/** A time written in a step, and the timer it is, if it is one (-1 when not). */
export interface StepTimeMark extends StepDuration {
  timerIndex: number;
}

/** The times written in a step's text, each matched to the step's timer for the same length. */
export function stepTimeMarks(step: RecipeStep): StepTimeMark[] {
  const used = new Set<number>();
  return findDurations(step.text).map((d) => {
    const timerIndex = step.timers.findIndex((t, j) => !used.has(j) && t.seconds === d.seconds);
    if (timerIndex >= 0) used.add(timerIndex);
    return { ...d, timerIndex };
  });
}

/** Tapping a time in the text: makes it a timer, or takes its timer away. */
export function toggleTimeMark(steps: readonly RecipeStep[], index: number, mark: StepTimeMark): RecipeStep[] {
  const step = steps[index];
  if (!step) return [...steps];
  if (mark.timerIndex >= 0) return setStepTimer(steps, index, mark.timerIndex, null);
  // Keep the timers in the order their times appear in the text.
  const marks = stepTimeMarks(step);
  const before = marks.filter((m) => m.start < mark.start && m.timerIndex >= 0).length;
  const timers = [...step.timers];
  timers.splice(before, 0, { label: mark.label, seconds: mark.seconds });
  return steps.map((s, i) => (i === index ? { ...s, timers } : s));
}

/** Pieces of a step's text for drawing: plain runs and marked times. */
export type StepTextPiece = { text: string; mark: null } | { text: string; mark: StepTimeMark };

export function stepTextPieces(step: RecipeStep, text: string = step.text): StepTextPiece[] {
  // Times are found in the shown text, so "Show original" still marks them.
  const marks = text === step.text ? stepTimeMarks(step) : stepTimeMarks({ ...step, text });
  const out: StepTextPiece[] = [];
  let at = 0;
  for (const m of marks) {
    if (m.start > at) out.push({ text: text.slice(at, m.start), mark: null });
    out.push({ text: text.slice(m.start, m.end), mark: m });
    at = m.end;
  }
  if (at < text.length) out.push({ text: text.slice(at), mark: null });
  return out;
}

/** What a new timer for a step starts at: the first time its text names that isn't a timer yet, else 10 minutes. */
export function newTimerFor(step: RecipeStep): RecipeStepTimer {
  const free = stepTimeMarks(step).find((m) => m.timerIndex < 0);
  if (free) return { label: free.label, seconds: free.seconds };
  const word = step.text.match(/[A-Za-z][A-Za-z'-]+/)?.[0];
  return { label: word ? word[0].toUpperCase() + word.slice(1).toLowerCase() : 'Timer', seconds: 600 };
}
