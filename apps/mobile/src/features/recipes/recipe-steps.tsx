// Recipes v2 R1: the recipe's Steps (mockup 3A), native twin of
// apps/web/src/app/recipes/recipe-steps.tsx. One card, a line per step (H4):
// the step number, the text, the ingredients it uses as portal chips (tap
// opens the ingredient in place, PC), and its timers. "Show original" swaps
// the tidy text for the book's own wording.
//
// With an `editor` the steps are edited right here (pick page, Dec 2026):
// tap a step to change it (Return splits it at the cursor), hold one to drag
// it, swipe left to delete it (with Undo), tap a time in the text to make it
// a timer or take its timer away, fix a timer chip in place, and add steps at
// the bottom or paste a whole method. While a cook runs, a tap never opens a
// step: a small pencil does.
import * as React from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Check, ClipboardPaste, Minus, Pencil, Plus, Thermometer, Timer, Trash2, X } from '@homeup/ui/src/icons';
import {
  Button,
  CardBox,
  Input,
  PortalChip,
  ReorderableList,
  SwipeActions,
  Text,
  cn,
  haptics,
  usePopRowRule,
} from '@homeup/ui';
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

export interface RecipeStepsProps {
  steps: RecipeStep[];
  ingredients: RecipeIngredient[];
  onOpenIngredient?: (ing: RecipeIngredient) => void;
  /** Draws a step's timer; default is plain meta text. Running cooks pass a tappable chip. */
  renderTimer?: (timer: RecipeStepTimer, stepIndex: number, timerIndex: number) => React.ReactNode;
  /** The step a running cook is on, tinted so it is easy to find. */
  currentStep?: number | null;
  /** Makes the steps editable in place. */
  editor?: StepEditor;
  /** A cook is running: a tap on a step no longer opens it. */
  cooking?: boolean;
}

const TABULAR = { fontVariant: ['tabular-nums' as const] };

export function RecipeSteps({ steps, ingredients, onOpenIngredient, renderTimer, currentStep, editor, cooking }: RecipeStepsProps) {
  const [showOriginal, setShowOriginal] = React.useState(false);
  const canShowOriginal = hasOriginalWording(steps) && editor?.editing == null;
  const rule = usePopRowRule();

  if (steps.length === 0 && !editor) {
    return <Text className="px-1 text-sm text-muted-foreground">No steps yet. Edit the recipe to add some.</Text>;
  }

  const addingAtEnd = editor?.editing === steps.length;
  const items = steps.map((step, i) => ({ step, i }));
  const renderStep = ({ step, i }: { step: RecipeStep; i: number }) => (
    <View className={cn(i > 0 && 'border-t border-border/60')} style={i > 0 ? rule : undefined}>
      {editor?.editing === i ? (
        <StepField number={i + 1} initial={step.text} step={step} stepIndex={i} editor={editor} />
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
        />
      )}
    </View>
  );

  return (
    <View className="gap-2">
      <View className="min-h-6 flex-row items-center justify-between px-1">
        <Text className="text-micro-label uppercase text-muted-foreground">Steps</Text>
        {canShowOriginal && (
          <Pressable
            onPress={() => setShowOriginal((v) => !v)}
            accessibilityRole="button"
            hitSlop={{ top: 10, bottom: 10 }}
            className="-my-2 h-10 justify-center rounded-lg px-2"
          >
            <Text className="text-xs font-medium text-primary">{showOriginal ? 'Show tidy steps' : 'Show original'}</Text>
          </Pressable>
        )}
      </View>
      <CardBox className="overflow-hidden rounded-3xl border border-border/60 bg-card">
        {steps.length === 0 && !addingAtEnd && (
          <View className="flex-row items-start gap-3 px-4 py-3.5">
            <View className="h-9 w-9 items-center justify-center rounded-xl bg-muted">
              <Timer size={16} className="text-muted-foreground" />
            </View>
            <View className="min-w-0 flex-1 gap-1">
              <Text className="text-sm font-medium text-foreground">No steps yet</Text>
              <Text className="text-sm text-muted-foreground">
                Add the method and each step gets its own timers, plus a cook mode that walks you through it.
              </Text>
            </View>
          </View>
        )}
        {editor ? (
          <ReorderableList
            container="plain"
            data={items}
            keyExtractor={({ i }) => `step-${i}`}
            disabled={editor.editing != null}
            onReorder={(ids) => {
              // One row moved: the span that changed starts or ends at it.
              const order = ids.map((id) => Number(id.slice(5)));
              const a = order.findIndex((n, k) => n !== k);
              if (a < 0) return;
              let b = order.length - 1;
              while (b > a && order[b] === b) b--;
              if (order[a] === a + 1) editor.move(a, b);
              else editor.move(b, a);
            }}
            renderItem={(item) => renderStep(item)}
          />
        ) : (
          items.map((item) => <React.Fragment key={item.i}>{renderStep(item)}</React.Fragment>)
        )}
        {editor && addingAtEnd && (
          <View className={cn(steps.length > 0 && 'border-t border-border/60')} style={steps.length > 0 ? rule : undefined}>
            <StepField key={`new-${steps.length}`} number={steps.length + 1} initial="" stepIndex={steps.length} editor={editor} />
          </View>
        )}
        {editor && editor.pasting && (
          <View className={cn(steps.length > 0 && 'border-t border-border/60')} style={steps.length > 0 ? rule : undefined}>
            <PastePanel editor={editor} />
          </View>
        )}
        {editor && !addingAtEnd && !editor.pasting && (
          <View
            className={cn('flex-row flex-wrap items-center justify-between gap-2 px-3 py-2', steps.length > 0 && 'border-t border-border/60')}
            style={steps.length > 0 ? rule : undefined}
          >
            <Pressable
              onPress={editor.addAtEnd}
              accessibilityRole="button"
              className="min-h-11 flex-row items-center gap-2 px-1"
            >
              <View className="h-6 w-6 items-center justify-center rounded-full border-2 border-dashed border-foreground">
                <Plus size={13} className="text-foreground" />
              </View>
              <Text className="text-sm font-semibold text-foreground">Add a step</Text>
            </Pressable>
            <Button variant="outline" size="sm" onPress={() => editor.setPasting(true)} className="h-9 px-3">
              <ClipboardPaste size={14} className="text-foreground" />
              <Text className="text-sm font-medium text-foreground">Paste steps</Text>
            </Button>
          </View>
        )}
      </CardBox>
    </View>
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
}) {
  const used = stepIngredients(step, ingredients);
  const editable = !!editor;
  const tapToEdit = editable && !cooking;
  const timerOpen = editor?.timer?.step === stepIndex ? editor.timer : null;
  const body = (
    <Pressable
      disabled={!tapToEdit}
      onPress={() => editor?.edit(stepIndex)}
      accessibilityHint={tapToEdit ? 'Tap to edit, hold to move' : undefined}
      className={cn('flex-row gap-3 bg-card px-4 py-3.5', current && 'bg-accent/50')}
    >
      <Text className={cn('w-5 pt-px font-mono text-xs', current ? 'text-primary' : 'text-muted-foreground')} style={TABULAR}>
        {number}
      </Text>
      <View className="min-w-0 flex-1 gap-2">
        <Text className="text-sm leading-relaxed text-foreground">
          {stepTextPieces(step, text).map((p, k) =>
            p.mark && editable && !cooking ? (
              <Text
                key={k}
                onPress={() => {
                  haptics.tick();
                  editor.toggleTime(stepIndex, p.mark!);
                }}
                accessibilityRole="button"
                accessibilityLabel={p.mark.timerIndex >= 0 ? `${p.text}: timer on, tap to remove it` : `${p.text}: tap to make it a timer`}
                className={cn(
                  'text-sm font-medium text-foreground',
                  p.mark.timerIndex >= 0 ? 'bg-primary/15' : 'underline',
                )}
                style={p.mark.timerIndex >= 0 ? undefined : { textDecorationStyle: 'dotted' }}
              >
                {p.text}
              </Text>
            ) : (
              <React.Fragment key={k}>{p.text}</React.Fragment>
            ),
          )}
        </Text>
        {(used.length > 0 || !!step.temp) && (
          <View className="flex-row flex-wrap items-center gap-2">
            {!!step.temp && (
              <View className="flex-row items-center gap-1">
                <Thermometer size={13} className="text-muted-foreground" />
                <Text className="font-mono text-xs text-muted-foreground">{step.temp}</Text>
              </View>
            )}
            {used.map((ing) =>
              onOpenIngredient ? (
                <PortalChip key={ing.id} label={ingredientPillLabel(ing)} onOpen={() => onOpenIngredient(ing)} />
              ) : (
                <Text key={ing.id} className="text-xs text-muted-foreground">
                  {ingredientPillLabel(ing)}
                </Text>
              ),
            )}
          </View>
        )}
        {step.timers.length > 0 && (
          <View className="flex-row flex-wrap items-center gap-2">
            {step.timers.map((t, j) =>
              renderTimer ? (
                <React.Fragment key={j}>{renderTimer(t, stepIndex, j)}</React.Fragment>
              ) : (
                <View key={j} className="flex-row items-center gap-1">
                  <Timer size={13} className="text-muted-foreground" />
                  <Text className="text-xs text-muted-foreground">
                    {t.label} · <Text className="font-mono text-xs text-muted-foreground">{formatTimerDuration(t.seconds)}</Text>
                  </Text>
                </View>
              ),
            )}
          </View>
        )}
        {timerOpen && editor && <TimerPanel step={step} index={timerOpen.index} editor={editor} />}
      </View>
      {editable && cooking && (
        <Pressable
          onPress={() => editor.edit(stepIndex)}
          accessibilityRole="button"
          accessibilityLabel={`Edit step ${number}`}
          hitSlop={8}
          className="-my-1.5 -mr-2 h-9 w-9 items-center justify-center rounded-lg"
        >
          <Pencil size={16} className="text-muted-foreground" />
        </Pressable>
      )}
    </Pressable>
  );
  if (!editable) return body;
  return (
    <SwipeActions
      onSwipeLeft={() => {
        haptics.remove();
        editor.remove(stepIndex);
      }}
      left={{ bg: 'bg-destructive/15', activeBg: 'bg-destructive', icon: <Trash2 size={18} className="text-destructive" />, label: 'Delete' }}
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
  const [value, setValue] = React.useState(initial);
  const valueRef = React.useRef(initial);
  const cursor = React.useRef(initial.length);
  const inputRef = React.useRef<TextInput>(null);
  // A press on a toolbar button closes the keyboard first: don't treat that
  // blur as Done until the button has had its turn.
  const pressing = React.useRef(false);
  const timerOpen = editor.timer?.step === stepIndex ? editor.timer : null;
  const set = (v: string) => {
    valueRef.current = v;
    setValue(v);
  };
  const hold = () => {
    pressing.current = true;
  };
  const release = (run: () => void) => () => {
    pressing.current = false;
    run();
  };
  return (
    <View className="gap-2.5 bg-card px-4 py-3">
      <View className="flex-row gap-3">
        <Text className="w-5 pt-2.5 font-mono text-xs text-muted-foreground" style={TABULAR}>
          {number}
        </Text>
        <View className="min-w-0 flex-1">
          <Input
            ref={inputRef}
            autoFocus
            multiline
            submitBehavior="submit"
            returnKeyType="next"
            value={value}
            accessibilityLabel={`Step ${number}`}
            placeholder={step ? undefined : 'Type the next step'}
            onChangeText={(v) => {
              // A pasted method (several lines) becomes several steps.
              if (v.includes('\n') && splitPastedMethod(v).length > 1) {
                editor.pasteInto(stepIndex, v);
                return;
              }
              set(v.replace(/\n/g, ' '));
            }}
            onSelectionChange={(e) => {
              cursor.current = e.nativeEvent.selection.start;
            }}
            onSubmitEditing={() => editor.split(stepIndex, valueRef.current, cursor.current)}
            onBlur={() => {
              setTimeout(() => {
                if (!pressing.current) editor.done(stepIndex, valueRef.current);
              }, 120);
            }}
            className="h-auto min-h-10 py-2 text-sm leading-relaxed"
          />
        </View>
      </View>
      {step && step.timers.length > 0 && (
        <View className="flex-row flex-wrap items-center gap-2 pl-8">
          {step.timers.map((t, j) => (
            <View key={j} className="h-8 flex-row items-center rounded-full border border-border bg-primary/10">
              <Pressable
                onPressIn={hold}
                onPress={release(() => editor.openTimer(stepIndex, j))}
                accessibilityRole="button"
                accessibilityLabel={`Change ${t.label} timer, ${formatTimerDuration(t.seconds)}`}
                className="h-full flex-row items-center gap-1 pl-2.5 pr-1.5"
              >
                <Timer size={13} className="text-foreground" />
                <Text className="text-xs font-medium text-foreground">
                  {t.label} · <Text className="font-mono text-xs text-foreground">{formatTimerDuration(t.seconds)}</Text>
                </Text>
              </Pressable>
              <Pressable
                onPressIn={hold}
                onPress={release(() => editor.saveTimerAt(stepIndex, j, null))}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${t.label} timer`}
                hitSlop={6}
                className="mr-1 h-6 w-6 items-center justify-center rounded-full"
              >
                <X size={13} className="text-foreground" />
              </Pressable>
            </View>
          ))}
        </View>
      )}
      {timerOpen && step && (
        <View className="pl-8">
          <TimerPanel step={step} index={timerOpen.index} editor={editor} />
        </View>
      )}
      <View className="flex-row flex-wrap items-center gap-2 pl-8">
        {step && (
          <>
            <Button variant="outline" size="sm" className="h-9 px-3" onPressIn={hold} onPress={release(() => editor.openTimer(stepIndex, step.timers.length))}>
              <Timer size={14} className="text-foreground" />
              <Text className="text-sm font-medium text-foreground">Timer</Text>
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-9 px-3"
              onPressIn={hold}
              onPress={release(() => {
                haptics.remove();
                editor.remove(stepIndex);
              })}
            >
              <Trash2 size={14} className="text-foreground" />
              <Text className="text-sm font-medium text-foreground">Delete</Text>
            </Button>
          </>
        )}
        <Button size="sm" className="h-9 px-3" onPressIn={hold} onPress={release(() => editor.done(stepIndex, valueRef.current))}>
          <Check size={14} className="text-primary-foreground" />
          <Text className="text-sm font-medium text-primary-foreground">Done</Text>
        </Button>
      </View>
    </View>
  );
}

function TimerPanel({ step, index, editor }: { step: RecipeStep; index: number; editor: StepEditor }) {
  const existing = step.timers[index];
  const start = existing ?? newTimerFor(step);
  const [label, setLabel] = React.useState(start.label);
  const [seconds, setSeconds] = React.useState(start.seconds);
  return (
    <View className="gap-3 rounded-2xl border border-border bg-background p-3">
      <Input value={label} onChangeText={setLabel} accessibilityLabel="Timer name" className="h-10 text-sm font-medium" />
      <View className="flex-row items-center justify-between gap-3">
        <Button variant="outline" size="icon" className="h-10 w-10 rounded-full" accessibilityLabel="Less time" onPress={() => setSeconds((s) => nudgeTimerSeconds(s, -1))}>
          <Minus size={16} className="text-foreground" />
        </Button>
        <Text className="text-display text-xl text-foreground" style={TABULAR}>
          {formatTimerDuration(seconds)}
        </Text>
        <Button variant="outline" size="icon" className="h-10 w-10 rounded-full" accessibilityLabel="More time" onPress={() => setSeconds((s) => nudgeTimerSeconds(s, 1))}>
          <Plus size={16} className="text-foreground" />
        </Button>
      </View>
      <View className="flex-row justify-end gap-2">
        <Button variant="ghost" size="sm" className="h-9 px-3" onPress={editor.closeTimer}>
          <Text className="text-sm font-medium text-foreground">Cancel</Text>
        </Button>
        <Button size="sm" className="h-9 px-3" onPress={() => editor.saveTimer({ label, seconds })}>
          <Text className="text-sm font-medium text-primary-foreground">{existing ? 'Save timer' : 'Add timer'}</Text>
        </Button>
      </View>
    </View>
  );
}

function PastePanel({ editor }: { editor: StepEditor }) {
  const [text, setText] = React.useState('');
  const count = splitPastedMethod(text).length;
  return (
    <View className="gap-2.5 px-4 py-3">
      <Input
        autoFocus
        multiline
        value={text}
        onChangeText={setText}
        accessibilityLabel="Paste the method"
        placeholder="Paste the method. Each line becomes a step."
        textAlignVertical="top"
        className="h-32 py-2 text-sm leading-relaxed"
      />
      <View className="flex-row items-center justify-end gap-2">
        <Button variant="ghost" size="sm" className="h-9 px-3" onPress={() => editor.setPasting(false)}>
          <Text className="text-sm font-medium text-foreground">Cancel</Text>
        </Button>
        <Button size="sm" className="h-9 px-3" disabled={count === 0} onPress={() => editor.paste(text)}>
          <Text className="text-sm font-medium text-primary-foreground">
            {count === 0 ? 'Add steps' : count === 1 ? 'Add 1 step' : `Add ${count} steps`}
          </Text>
        </Button>
      </View>
    </View>
  );
}
