'use client';

// Recipes v2 R1: the recipe's Steps (mockup 3A). One card, a line per step
// (H4): the step number, the text, the ingredients it uses as portal chips
// (tap opens the ingredient in place, PC), and its timers. "Show original"
// swaps the tidy text for the book's own wording.
//
// With an `editor` the steps are edited right here (pick page, Dec 2026):
// tap a step to change it (Return splits it at the cursor), hold one to drag
// it, swipe left to delete it (with Undo), tap a time in the text to make it
// a timer or take its timer away, fix a timer chip in place, and add steps at
// the bottom or paste a whole method. While a cook runs, a tap never opens a
// step: a small pencil does.

import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Check, ClipboardPaste, Minus, Pencil, Plus, Thermometer, Timer, Trash2, X } from "@/components/ui/icons";
import {
  formatTimerDuration,
  hasOriginalWording,
  ingredientPillLabel,
  newTimerFor,
  nudgeTimerSeconds,
  splitPastedMethod,
  stepIngredients,
  stepTextPieces,
  type RecipeIngredient,
  type RecipeStep,
  type RecipeStepTimer,
  type StepEditor,
} from '@homeup/core';
import { Button } from '@/components/ui/button';
import { PortalChip } from '@/components/ui/portal-chip';
import { SwipeActions } from '@/components/ui/swipe-actions';
import { cn } from '@/lib/utils';

export interface RecipeStepsProps {
  steps: RecipeStep[];
  ingredients: RecipeIngredient[];
  onOpenIngredient?: (ing: RecipeIngredient) => void;
  /** Draws a step's timer; default is plain meta text. Running cooks pass a tappable chip. */
  renderTimer?: (timer: RecipeStepTimer, stepIndex: number, timerIndex: number) => ReactNode;
  /** The step a running cook is on, tinted so it is easy to find. */
  currentStep?: number | null;
  /** Makes the steps editable in place. */
  editor?: StepEditor;
  /** A cook is running: a tap on a step no longer opens it. */
  cooking?: boolean;
}

const HOLD_MS = 250;

export function RecipeSteps({ steps, ingredients, onOpenIngredient, renderTimer, currentStep, editor, cooking }: RecipeStepsProps) {
  const [showOriginal, setShowOriginal] = useState(false);
  const canShowOriginal = hasOriginalWording(steps) && editor?.editing == null;
  const lastDrag = useRef(0);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { delay: HOLD_MS, tolerance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: HOLD_MS, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const ids = steps.map((_, i) => `step-${i}`);
  const onDragEnd = (e: DragEndEvent) => {
    lastDrag.current = Date.now();
    if (!editor || !e.over || e.active.id === e.over.id) return;
    editor.move(ids.indexOf(String(e.active.id)), ids.indexOf(String(e.over.id)));
  };

  if (steps.length === 0 && !editor) {
    return <p className="px-1 text-sm text-muted-foreground">No steps yet. Edit the recipe to add some.</p>;
  }

  const addingAtEnd = editor?.editing === steps.length;

  return (
    <div className="space-y-2">
      <div className="flex min-h-6 items-center justify-between px-1">
        <h2 className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Steps</h2>
        {canShowOriginal && (
          <button
            type="button"
            onClick={() => setShowOriginal((v) => !v)}
            className="-my-2 h-10 rounded-lg px-2 text-xs font-medium text-primary hover:bg-accent"
          >
            {showOriginal ? 'Show tidy steps' : 'Show original'}
          </button>
        )}
      </div>
      <div className="overflow-hidden rounded-3xl border border-border/60 bg-card shadow-[var(--card-shadow)]">
        {steps.length === 0 && !addingAtEnd && (
          <div className="flex items-start gap-3 px-4 py-3.5">
            <span aria-hidden className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
              <Timer className="h-4 w-4" />
            </span>
            <div className="min-w-0 space-y-1">
              <p className="text-sm font-medium text-foreground">No steps yet</p>
              <p className="text-sm text-muted-foreground">
                Add the method and each step gets its own timers, plus a cook mode that walks you through it.
              </p>
            </div>
          </div>
        )}
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd} onDragCancel={() => (lastDrag.current = Date.now())}>
          <SortableContext items={ids} strategy={verticalListSortingStrategy}>
            <ol className="divide-y divide-border/60">
              {steps.map((step, i) => (
                <SortableStep key={ids[i]} id={ids[i]} disabled={!editor || editor.editing != null}>
                  {editor?.editing === i ? (
                    <StepField
                      number={i + 1}
                      initial={step.text}
                      step={step}
                      stepIndex={i}
                      editor={editor}
                    />
                  ) : (
                    <StepRow
                      number={i + 1}
                      step={step}
                      stepIndex={i}
                      text={showOriginal && step.original ? step.original : step.text}
                      ingredients={ingredients}
                      onOpenIngredient={onOpenIngredient}
                      renderTimer={renderTimer}
                      current={currentStep === i}
                      editor={editor}
                      cooking={!!cooking}
                      justDragged={() => Date.now() - lastDrag.current < 400}
                    />
                  )}
                </SortableStep>
              ))}
            </ol>
          </SortableContext>
        </DndContext>
        {editor && addingAtEnd && (
          <div className="border-t border-border/60">
            <StepField key={`new-${steps.length}`} number={steps.length + 1} initial="" stepIndex={steps.length} editor={editor} />
          </div>
        )}
        {editor && editor.pasting && <PastePanel editor={editor} />}
        {editor && !addingAtEnd && !editor.pasting && (
          <div className={cn('flex flex-wrap items-center justify-between gap-2 px-3 py-2', steps.length > 0 && 'border-t border-border/60')}>
            <button
              type="button"
              onClick={editor.addAtEnd}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg px-1 text-sm font-semibold text-foreground hover:text-primary"
            >
              <span aria-hidden className="inline-flex h-6 w-6 items-center justify-center rounded-full border-2 border-dashed border-current">
                <Plus className="h-3.5 w-3.5" />
              </span>
              Add a step
            </button>
            <Button type="button" variant="outline" size="sm" className="h-9 px-3" onClick={() => editor.setPasting(true)}>
              <ClipboardPaste />
              Paste steps
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

function SortableStep({ id, disabled, children }: { id: string; disabled: boolean; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id, disabled });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        'relative bg-card',
        // Lifted like a sticker while it moves.
        isDragging && 'z-10 -rotate-2 rounded-2xl border-2 border-foreground [box-shadow:var(--pop-drop-xxl)_0_0_var(--primary)] motion-reduce:rotate-0',
        !disabled && 'select-none [-webkit-touch-callout:none]',
      )}
      {...attributes}
      {...listeners}
      // The sortable's role and tab stop would swallow the row's own controls.
      role="listitem"
      tabIndex={-1}
    >
      {children}
    </li>
  );
}

function StepRow({
  number,
  step,
  stepIndex,
  text,
  ingredients,
  onOpenIngredient,
  renderTimer,
  current,
  editor,
  cooking,
  justDragged,
}: {
  number: number;
  step: RecipeStep;
  stepIndex: number;
  text: string;
  ingredients: RecipeIngredient[];
  onOpenIngredient?: (ing: RecipeIngredient) => void;
  renderTimer?: RecipeStepsProps['renderTimer'];
  current: boolean;
  editor?: StepEditor;
  cooking: boolean;
  justDragged: () => boolean;
}) {
  const used = stepIngredients(step, ingredients);
  const editable = !!editor;
  const tapToEdit = editable && !cooking;
  const timerOpen = editor?.timer?.step === stepIndex ? editor.timer : null;
  const body = (
    <div
      className={cn('flex gap-3 px-4 py-3.5', current && 'bg-accent/50', tapToEdit && 'cursor-text')}
      aria-current={current ? 'step' : undefined}
      onClick={() => {
        if (tapToEdit && !justDragged()) editor.edit(stepIndex);
      }}
    >
      <span className={cn('w-5 shrink-0 pt-px font-mono text-xs tabular-nums', current ? 'text-primary' : 'text-muted-foreground')}>
        {number}
      </span>
      <div className="min-w-0 flex-1 space-y-2">
        <p className="text-sm leading-relaxed text-foreground">
          {stepTextPieces(step, text).map((p, k) =>
            p.mark && editable && !cooking ? (
              <button
                key={k}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  editor.toggleTime(stepIndex, p.mark!);
                }}
                aria-label={p.mark.timerIndex >= 0 ? `${p.text}: timer on, tap to remove it` : `${p.text}: tap to make it a timer`}
                className={cn(
                  'rounded px-0.5 font-medium',
                  p.mark.timerIndex >= 0
                    ? 'bg-primary/15 text-foreground'
                    : 'underline decoration-dotted decoration-2 underline-offset-[3px]',
                )}
              >
                {p.text}
              </button>
            ) : (
              <span key={k}>{p.text}</span>
            ),
          )}
        </p>
        {(used.length > 0 || step.temp) && (
          <div className="flex flex-wrap items-center gap-2">
            {step.temp && (
              <span className="inline-flex items-center gap-1 font-mono text-xs text-muted-foreground">
                <Thermometer className="h-3.5 w-3.5" />
                {step.temp}
              </span>
            )}
            {used.map((ing) =>
              onOpenIngredient ? (
                <PortalChip key={ing.id} label={ingredientPillLabel(ing)} onOpen={() => onOpenIngredient(ing)} />
              ) : (
                <span key={ing.id} className="text-xs text-muted-foreground">
                  {ingredientPillLabel(ing)}
                </span>
              ),
            )}
          </div>
        )}
        {step.timers.length > 0 && (
          <div className="flex flex-wrap items-center gap-2" onClick={(e) => e.stopPropagation()}>
            {step.timers.map((t, j) =>
              renderTimer ? (
                <span key={j}>{renderTimer(t, stepIndex, j)}</span>
              ) : (
                <span key={j} className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                  <Timer className="h-3.5 w-3.5" />
                  {t.label} · <span className="font-mono">{formatTimerDuration(t.seconds)}</span>
                </span>
              ),
            )}
          </div>
        )}
        {timerOpen && editor && <TimerPanel step={step} index={timerOpen.index} editor={editor} />}
      </div>
      {editable && cooking && (
        <button
          type="button"
          aria-label={`Edit step ${number}`}
          onClick={(e) => {
            e.stopPropagation();
            editor.edit(stepIndex);
          }}
          className="-my-1.5 -mr-2 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <Pencil className="h-4 w-4" />
        </button>
      )}
    </div>
  );
  if (!editable) return body;
  return (
    <SwipeActions
      onSwipeLeft={() => editor.remove(stepIndex)}
      left={{ bg: 'bg-destructive/15', activeBg: 'bg-destructive', icon: <Trash2 className="h-4 w-4 text-destructive" />, label: 'Delete' }}
    >
      {body}
    </SwipeActions>
  );
}

function StepField({
  number,
  initial,
  step,
  stepIndex,
  editor,
}: {
  number: number;
  initial: string;
  step?: RecipeStep;
  stepIndex: number;
  editor: StepEditor;
}) {
  const [value, setValue] = useState(initial);
  const ref = useRef<HTMLTextAreaElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  const timerOpen = editor.timer?.step === stepIndex ? editor.timer : null;
  // Toolbar buttons keep the field's focus, so pressing one doesn't close the step first.
  const keepFocus = (e: React.MouseEvent) => e.preventDefault();
  return (
    <div
      ref={rowRef}
      className="space-y-2.5 px-4 py-3"
      onBlur={(e) => {
        if (rowRef.current?.contains(e.relatedTarget as Node | null)) return;
        editor.done(stepIndex, value);
      }}
    >
      <div className="flex gap-3">
        <span className="w-5 shrink-0 pt-2 font-mono text-xs tabular-nums text-muted-foreground">{number}</span>
        <textarea
          ref={ref}
          rows={1}
          value={value}
          aria-label={`Step ${number}`}
          placeholder={step ? undefined : 'Type the next step'}
          enterKeyHint="next"
          onChange={(e) => setValue(e.target.value)}
          onPaste={(e) => {
            const pasted = e.clipboardData.getData('text');
            if (splitPastedMethod(pasted).length < 2) return;
            e.preventDefault();
            const el = e.currentTarget;
            editor.pasteInto(stepIndex, value.slice(0, el.selectionStart) + pasted + value.slice(el.selectionEnd));
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              editor.split(stepIndex, value, e.currentTarget.selectionStart);
            } else if (e.key === 'Escape') {
              e.preventDefault();
              editor.done(stepIndex, value);
            }
          }}
          className="min-h-10 w-full resize-none overflow-hidden rounded-xl border border-input bg-background px-3 py-2 text-base leading-relaxed text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm"
        />
      </div>
      {step && step.timers.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 pl-8">
          {step.timers.map((t, j) => (
            <span key={j} className="inline-flex h-8 items-center rounded-full border border-border bg-primary/10 text-xs font-medium text-foreground">
              <button
                type="button"
                onMouseDown={keepFocus}
                onClick={() => editor.openTimer(stepIndex, j)}
                className="inline-flex h-full items-center gap-1 pl-2.5 pr-1.5"
                aria-label={`Change ${t.label} timer, ${formatTimerDuration(t.seconds)}`}
              >
                <Timer className="h-3.5 w-3.5" />
                {t.label} · <span className="font-mono">{formatTimerDuration(t.seconds)}</span>
              </button>
              <button
                type="button"
                onMouseDown={keepFocus}
                onClick={() => editor.saveTimerAt(stepIndex, j, null)}
                className="mr-1 inline-flex h-6 w-6 items-center justify-center rounded-full hover:bg-muted"
                aria-label={`Remove ${t.label} timer`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          ))}
        </div>
      )}
      {timerOpen && step && <div className="pl-8"><TimerPanel step={step} index={timerOpen.index} editor={editor} /></div>}
      <div className="flex flex-wrap items-center gap-2 pl-8">
        {step && (
          <>
            <Button type="button" variant="outline" size="sm" className="h-9 px-3" onMouseDown={keepFocus} onClick={() => editor.openTimer(stepIndex, step.timers.length)}>
              <Timer />
              Timer
            </Button>
            <Button type="button" variant="outline" size="sm" className="h-9 px-3" onMouseDown={keepFocus} onClick={() => editor.remove(stepIndex)}>
              <Trash2 />
              Delete
            </Button>
          </>
        )}
        <Button type="button" size="sm" className="h-9 px-3" onMouseDown={keepFocus} onClick={() => editor.done(stepIndex, value)}>
          <Check />
          Done
        </Button>
      </div>
    </div>
  );
}

function TimerPanel({ step, index, editor }: { step: RecipeStep; index: number; editor: StepEditor }) {
  const existing = step.timers[index];
  const start = existing ?? newTimerFor(step);
  const [label, setLabel] = useState(start.label);
  const [seconds, setSeconds] = useState(start.seconds);
  return (
    <div className="space-y-3 rounded-2xl border border-border bg-background p-3" onClick={(e) => e.stopPropagation()}>
      <input
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        aria-label="Timer name"
        className="h-10 w-full rounded-lg border border-input bg-background px-3 text-base font-medium outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm"
      />
      <div className="flex items-center justify-between gap-3">
        <Button type="button" variant="outline" size="icon" className="size-10 rounded-full" aria-label="Less time" onClick={() => setSeconds((s) => nudgeTimerSeconds(s, -1))}>
          <Minus />
        </Button>
        <span className="text-xl font-bold tabular-nums">{formatTimerDuration(seconds)}</span>
        <Button type="button" variant="outline" size="icon" className="size-10 rounded-full" aria-label="More time" onClick={() => setSeconds((s) => nudgeTimerSeconds(s, 1))}>
          <Plus />
        </Button>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" className="h-9 px-3" onClick={editor.closeTimer}>
          Cancel
        </Button>
        <Button type="button" size="sm" className="h-9 px-3" onClick={() => editor.saveTimer({ label, seconds })}>
          {existing ? 'Save timer' : 'Add timer'}
        </Button>
      </div>
    </div>
  );
}

function PastePanel({ editor }: { editor: StepEditor }) {
  const [text, setText] = useState('');
  const count = splitPastedMethod(text).length;
  return (
    <div className="space-y-2.5 border-t border-border/60 px-4 py-3">
      <textarea
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={5}
        aria-label="Paste the method"
        placeholder="Paste the method. Each line becomes a step."
        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-base leading-relaxed outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm"
      />
      <div className="flex items-center justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" className="h-9 px-3" onClick={() => editor.setPasting(false)}>
          Cancel
        </Button>
        <Button type="button" size="sm" className="h-9 px-3" disabled={count === 0} onClick={() => editor.paste(text)}>
          {count === 0 ? 'Add steps' : count === 1 ? 'Add 1 step' : `Add ${count} steps`}
        </Button>
      </div>
    </div>
  );
}
