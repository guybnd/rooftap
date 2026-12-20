// A CPU profile of the app's JavaScript, recorded on the phone in a release build (HOUP-960).
//
// The Hermes sampling profiler (react-native-release-profiler) is native code, so it is only in an APK built
// after this change. On an older install the module is missing and the About row says the app needs an update.
// The JS loads the package only when a recording starts, so nothing runs at launch.
import { NativeModules } from 'react-native';

/** How long one recording runs. */
export const CPU_PROFILE_MS = 10_000;

export function cpuProfileAvailable(native: unknown = NativeModules.ReleaseProfiler): boolean {
  return native != null;
}

type Profiler = { startProfiling: () => boolean; stopProfiling: (saveToDownloads?: boolean) => Promise<string> };

function profiler(): Profiler {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('react-native-release-profiler') as Profiler;
}

let running: Promise<string> | null = null;

/** True while a recording runs (the About panel may have been left and opened again meanwhile). */
export function cpuProfileRunning(): boolean {
  return running !== null;
}

/**
 * Records for `ms`, then saves the profile to the phone's Downloads folder and resolves with its path.
 * Rejects when the profiler is missing or does not start. A second call while one runs gets the running one:
 * two overlapping recordings would stop the profiler under each other.
 */
export function recordCpuProfile(
  ms: number = CPU_PROFILE_MS,
  deps: { available?: boolean; profiler?: Profiler; wait?: (ms: number) => Promise<void> } = {},
): Promise<string> {
  if (running) return running;
  const run = record(ms, deps).finally(() => {
    running = null;
  });
  running = run;
  return run;
}

/** The file's own name: the native module hands back its first copy's path, not the one in Downloads. */
export function cpuProfileFileName(path: string): string {
  return path.split('/').pop() ?? path;
}

async function record(
  ms: number = CPU_PROFILE_MS,
  deps: { available?: boolean; profiler?: Profiler; wait?: (ms: number) => Promise<void> } = {},
): Promise<string> {
  if (!(deps.available ?? cpuProfileAvailable())) throw new Error('This app needs the next update to record a profile.');
  const p = deps.profiler ?? profiler();
  if (!p.startProfiling()) throw new Error('The profiler did not start.');
  await (deps.wait ?? ((d) => new Promise<void>((r) => setTimeout(r, d))))(ms);
  return p.stopProfiling(true);
}
