'use client';

// React glue for modules.ts (.docs/modules.md). One process-wide store holds
// the household's `group_modules` rows and the modules the server offers; each
// platform's DataCacheProvider feeds it (and hydrates it from its cold-boot
// snapshot), and every surface reads it through useModules(). A plain external
// store rather than context, because web's section switcher renders outside
// DataCacheProvider.

import { useMemo, useState, useSyncExternalStore } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  MODULES,
  availableModules,
  dependantsOf,
  isSectionEnabled,
  needsModulePicker,
  resolveEnabledModules,
  withModuleChoice,
  type GroupModuleRow,
  type ModuleDef,
  type ModuleId,
} from './modules';
import { isFeatureEnabled, type ModuleFeatureId } from './module-features';
import {
  STARTING_SETS,
  nextWelcomeStep,
  previousWelcomeStep,
  sameModuleSet,
  startingSetModules,
  type StartingSetDef,
  type StartingSetId,
  type WelcomeStep,
} from './first-run';
import { missingServerFeatures, serverSupports, type ServerFeatureDef, type ServerFeatureId, type ServerSchema } from './server-features';

interface ModulesState {
  /** null = unknown (not loaded yet, or the table is missing): every offered module counts as on. */
  rows: GroupModuleRow[] | null;
  /** Modules the server offers; null = all. */
  available: string[] | null;
  /** The server's schema (server-features.ts); undefined = not known yet. */
  schema: ServerSchema;
  /** `available` minus modules newer than the server's schema, in registry order. */
  offered: ModuleDef[];
  enabled: ReadonlySet<ModuleId>;
}

function compute(rows: GroupModuleRow[] | null, available: string[] | null, schema: ServerSchema, prev?: ModulesState): ModulesState {
  let offered = availableModules(available, schema);
  const offeredIds = offered.map((m) => m.id);
  let enabled: ReadonlySet<ModuleId> = rows === null ? new Set(offeredIds) : resolveEnabledModules({ available: offeredIds, rows });
  // Keep the previous list and Set when their members are the same, so whatever reads them doesn't redo its work.
  if (prev) {
    if (sameItems(prev.offered, offered)) offered = prev.offered;
    if (sameMembers(prev.enabled, enabled)) enabled = prev.enabled;
  }
  return { rows, available, schema, offered, enabled };
}

function sameItems<T>(a: readonly T[] | null, b: readonly T[] | null): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  return a.every((x, i) => x === b[i]);
}

function sameMembers<T>(a: ReadonlySet<T>, b: ReadonlySet<T>): boolean {
  if (a === b) return true;
  if (a.size !== b.size) return false;
  for (const x of a) if (!b.has(x)) return false;
  return true;
}

function sameRows(a: GroupModuleRow[] | null, b: GroupModuleRow[] | null): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  return a.every((row, i) => JSON.stringify(row) === JSON.stringify(b[i]));
}

// The server render (web SSR) never knows the household, so it shows every
// module; useSyncExternalStore swaps in the client state right after hydration.
const UNKNOWN_STATE: ModulesState = compute(null, null, undefined);

let state: ModulesState = UNKNOWN_STATE;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Replace the household's switches. null = unknown (keeps every offered module on). */
// Each setter does nothing when the value is the one already held: DataCacheProvider feeds the store on
// every load and every realtime echo, and each emit redrew every useModules reader.
export function setModuleRows(rows: GroupModuleRow[] | null): void {
  if (sameRows(state.rows, rows)) return;
  state = compute(rows, state.available, state.schema, state);
  emit();
}

/** Replace the list of modules the server offers. null = all. */
export function setAvailableModules(available: string[] | null): void {
  if (sameItems(state.available, available)) return;
  state = compute(state.rows, available, state.schema, state);
  emit();
}

/**
 * Record the server's schema from /api/public-config (`schemaVersion ?? null`
 * for a server that answered; null means it predates versioning). undefined
 * = not known yet.
 */
export function setServerSchema(schema: ServerSchema): void {
  if (state.schema === schema) return;
  state = compute(state.rows, state.available, schema, state);
  emit();
}

/** Shows switches at once, before their write lands. */
function applyModuleRows(writes: readonly Pick<GroupModuleRow, 'group_id' | 'module_id' | 'enabled'>[], userId: string | null): void {
  const updatedAt = new Date().toISOString();
  const written = new Set(writes.map((w) => `${w.group_id}:${w.module_id}`));
  setModuleRows([
    ...(state.rows ?? []).filter((r) => !written.has(`${r.group_id}:${r.module_id}`)),
    ...writes.map((w) => ({ ...w, updated_by: userId, updated_at: updatedAt })),
  ]);
}

/** The modules that come on along with `id`: the ones it needs that are off now. */
export function switchedOnWith(id: ModuleId): ModuleDef[] {
  const next = withModuleChoice(state.enabled, id, true);
  return MODULES.filter((m) => m.id !== id && next.has(m.id) && !state.enabled.has(m.id));
}

/** What the toast says after a switch that also brought others on; null when there were none. */
export function switchedOnNote(label: string, others: readonly ModuleDef[]): string | null {
  return others.length ? `${label} turned on, with ${others.map((m) => m.label).join(' and ')}` : null;
}

/**
 * Owner action from Settings > Modules: flip one module for the household.
 * Switching one on also switches on what it needs (switchedOnWith), or it
 * would stay off. Applies locally at once (no Save, Hearth M4), then upserts;
 * on failure the previous state comes back and the error message is returned
 * for a toast.
 * RLS only lets the owner write, so a member's attempt fails here too.
 */
export async function saveModuleSwitch(
  supabase: SupabaseClient,
  groupId: string,
  moduleId: ModuleId,
  enabled: boolean,
  userId: string | null,
): Promise<string | null> {
  const previous = state.rows;
  const writes = [moduleId, ...(enabled ? switchedOnWith(moduleId).map((m) => m.id) : [])].map((id) => ({
    group_id: groupId,
    module_id: id,
    enabled,
  }));
  applyModuleRows(writes, userId);
  const { error } = await supabase.from('group_modules').upsert(writes, { onConflict: 'group_id,module_id' });
  if (error) {
    setModuleRows(previous);
    return error.message;
  }
  return null;
}

/**
 * Owner action from the first-run module picker: one row for every offered
 * module, ticked or not, so the household has made its choice and the picker
 * doesn't come back. Applies locally at once, which closes the picker; on
 * failure the previous state comes back (reopening it) and the error message
 * is returned for a toast.
 */
export async function saveModuleChoices(
  supabase: SupabaseClient,
  groupId: string,
  chosen: ReadonlySet<ModuleId>,
  userId: string | null,
): Promise<string | null> {
  const previous = state.rows;
  const writes = state.offered.map((m) => ({
    group_id: groupId,
    module_id: m.id,
    enabled: chosen.has(m.id),
  }));
  applyModuleRows(writes, userId);
  const { error } = await supabase.from('group_modules').upsert(writes, { onConflict: 'group_id,module_id' });
  if (error) {
    setModuleRows(previous);
    return error.message;
  }
  return null;
}

export function getModulesSnapshot(): {
  rows: GroupModuleRow[] | null;
  available: string[] | null;
  schema: ServerSchema;
} {
  return { rows: state.rows, available: state.available, schema: state.schema };
}

/**
 * The enabled set right now, for code outside React render (event handlers
 * deciding whether to write into another module, background sync). Inside a
 * component use useModules() so the surface re-renders on a switch.
 */
export function getEnabledModules(): ReadonlySet<ModuleId> {
  return state.enabled;
}

/** Test-only: back to the unknown state. */
export function resetModulesStore(): void {
  state = UNKNOWN_STATE;
  emit();
}

export interface UseModules {
  /** Modules on for this household on this server. */
  enabled: ReadonlySet<ModuleId>;
  isEnabled: (id: ModuleId) => boolean;
  /** Sections that aren't modules (home, profile) are always enabled. */
  isSectionEnabled: (sectionId: string) => boolean;
  /** Both on: the gate for a feature that spans two modules. */
  both: (a: ModuleId, b: ModuleId) => boolean;
  /** A named cross-module feature (module-features.ts): every module it needs is on. */
  feature: (id: ModuleFeatureId) => boolean;
  /** Modules the server offers, in registry order (the Settings > Modules list). */
  offered: ModuleDef[];
  /** False until the household's switches have loaded at least once. */
  known: boolean;
  /** A feature that needs a newer server (server-features.ts): this server has it. */
  server: (id: ServerFeatureId) => boolean;
  /** What updating this self-hosted server would add; empty when it is current. */
  serverUpdateAdds: ServerFeatureDef[];
  /** The server's schema (server-features.ts); undefined until known. */
  schema: ServerSchema;
}

// One UseModules object per state, shared by every reader: the update list and the closures are worked
// out once per change of state, not once per mounted useModules.
const derivedModules = new WeakMap<ModulesState, UseModules>();

function modulesFor(s: ModulesState): UseModules {
  const kept = derivedModules.get(s);
  if (kept) return kept;
  const derived: UseModules = {
    enabled: s.enabled,
    isEnabled: (id: ModuleId) => s.enabled.has(id),
    isSectionEnabled: (sectionId: string) => isSectionEnabled(sectionId, s.enabled),
    both: (a: ModuleId, b: ModuleId) => s.enabled.has(a) && s.enabled.has(b),
    feature: (id: ModuleFeatureId) => isFeatureEnabled(id, s.enabled),
    offered: s.offered,
    known: s.rows !== null,
    server: (id: ServerFeatureId) => serverSupports(id, s.schema),
    serverUpdateAdds: [
      ...availableModules(s.available, undefined)
        .filter((m) => m.minSchema && !s.offered.includes(m))
        .map((m) => ({ minSchema: m.minSchema as string, label: m.label })),
      ...missingServerFeatures(s.schema),
    ],
    schema: s.schema,
  };
  derivedModules.set(s, derived);
  return derived;
}

/**
 * One cross-module feature's switch, for a component drawn many times (a list
 * row): it reads a boolean, so it builds none of useModules()'s helpers per
 * row and redraws only when that feature turns on or off (HOUP-966).
 */
export function useModuleFeature(id: ModuleFeatureId): boolean {
  return useSyncExternalStore(
    subscribe,
    () => isFeatureEnabled(id, state.enabled),
    () => isFeatureEnabled(id, UNKNOWN_STATE.enabled)
  );
}

export function useModules(): UseModules {
  const s = useSyncExternalStore(subscribe, () => state, () => UNKNOWN_STATE);
  return modulesFor(s);
}


export interface UseModulePicker {
  /** Show the picker: the owner's household hasn't chosen (needsModulePicker) and it wasn't skipped this session. */
  open: boolean;
  /** Modules the server offers, in registry order. */
  offered: ModuleDef[];
  /** The ticks: the defaults until the owner changes one. */
  chosen: ReadonlySet<ModuleId>;
  /** What a household gets without choosing; Skip saves these. */
  defaults: ReadonlySet<ModuleId>;
  /** Ticked modules that need `id`, which keep it ticked (same lock as Settings > Modules). */
  lockedBy: (id: ModuleId) => ModuleDef[];
  toggle: (id: ModuleId, on: boolean) => void;
  /** The starting sets (first-run.ts), each with the modules it ticks on this server. */
  sets: (StartingSetDef & { modules: ReadonlySet<ModuleId> })[];
  /** The set the ticks match, or null once the owner has changed them by hand. */
  set: StartingSetId | null;
  /** Tick exactly one starting set's modules. */
  chooseSet: (id: StartingSetId) => void;
  /** Hide the picker for the rest of this session, whether or not its save lands. */
  dismiss: () => void;
  /** The welcome flow's step (first-run.ts). Ready keeps the flow open after the tiles are saved. */
  step: WelcomeStep;
  /** Go to the next step (ready after the last one). */
  next: () => void;
  /** Go back a step; does nothing on the first. */
  back: () => void;
}

/**
 * State for the first-run module picker (.docs/modules.md, section 8), shared
 * by the web and native screens. The ticks live here rather than in the
 * store, so they survive a failed save that reopens the picker.
 */
export function useModulePicker(input: { isOwner: boolean; pendingInvitations: number }): UseModulePicker {
  const s = useSyncExternalStore(subscribe, () => state, () => UNKNOWN_STATE);
  const [picked, setPicked] = useState<ReadonlySet<ModuleId> | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [step, setStep] = useState<WelcomeStep>('home');
  const defaults = useMemo(
    () => resolveEnabledModules({ available: s.offered.map((m) => m.id), rows: [] }),
    [s.offered]
  );
  const chosen = picked ?? defaults;
  const sets = useMemo(
    () => STARTING_SETS.map((def) => ({ ...def, modules: startingSetModules(def.id, s.offered, defaults) })),
    [s.offered, defaults]
  );
  return {
    // Ready shows after the tiles are saved, which ends needsModulePicker.
    open: !dismissed && (step === 'ready' || needsModulePicker({ rows: s.rows, ...input })),
    offered: s.offered,
    chosen,
    defaults,
    lockedBy: (id) => dependantsOf(id, chosen),
    toggle: (id, on) => setPicked((prev) => withModuleChoice(prev ?? defaults, id, on)),
    sets,
    // The first set that matches wins, so Everyday shows while the ticks are the defaults.
    set: sets.find((x) => sameModuleSet(x.modules, chosen))?.id ?? null,
    chooseSet: (id) => {
      const next = sets.find((x) => x.id === id);
      if (next) setPicked(new Set(next.modules));
    },
    dismiss: () => setDismissed(true),
    step,
    next: () => setStep((cur) => nextWelcomeStep(cur)),
    back: () => setStep((cur) => previousWelcomeStep(cur) ?? cur),
  };
}
