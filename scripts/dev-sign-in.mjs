#!/usr/bin/env node
// Signs the Rooftap dev app on an emulator or phone into a test account over
// adb, so nobody types a password into the emulator.
//
// It reads the server's service key from .env.local, asks the server for a
// one-time magic-link token (admin generate_link, no email is sent), and opens
// mobile://dev-sign-in?token_hash=... in the app. The app trades the token for
// a session. Only the dev variant (com.homeup.mobile.dev) and the perf build
// (com.homeup.mobile.perf) accept the link.
// The store app ignores it (apps/mobile/src/lib/dev-sign-in.ts says why).
//
// Usage:
//   node scripts/dev-sign-in.mjs                      dev test account
//   node scripts/dev-sign-in.mjs demo                 the demo account
//   node scripts/dev-sign-in.mjs --email a@b.c        any account on the server
//   node scripts/dev-sign-in.mjs demo --avd rooftap_shots
//   node scripts/dev-sign-in.mjs demo --reset         fresh demo data, then sign in
//   node scripts/dev-sign-in.mjs stress               the stress household (heavy data for speed runs)
//
// Options:
//   dev | demo | stress
//                   Account preset. dev is TEST_EMAIL or dev@homeup.test.
//                   demo is DEMO_ACCOUNT_EMAIL from .env.local. stress is its
//                   +stress address: the stress household, the demo data
//                   copied about 20 times, for speed runs on a phone.
//   --email <e>     Any existing account instead of a preset.
//   --avd <name>    The running emulator with this AVD name.
//   --serial <s>    The adb serial. With neither, the only connected device.
//   --pkg <p>       App package. Default com.homeup.mobile.dev.
//   --reset         With demo or stress: put that household back to fresh data
//                   first, the same reset the server runs every night. It
//                   calls the server's /api/demo/reset (stress:
//                   /api/demo/stress-reset) with CRON_SECRET from the env
//                   file. The server only ever resets its own demo and stress
//                   households (fixed group ids), never another one.
//   --keep-cache    Keep the app's local data cache. By default the script
//                   restarts the app with an empty cache after the sign-in,
//                   so no rows from the last account linger.
//   --server <url>  The server for --reset. Default DEV_SIGN_IN_SERVER from
//                   the env file, else https://homeup.vercel.app.
//
// Env file: DEV_SIGN_IN_ENV, else .env.local in this checkout, else
// .env.local in the main checkout when this is a git worktree. It needs
// NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.
//
// The script never prints the service key or the token. The token works
// once and expires after the server's OTP expiry (one hour by default).
// The app has to be able to start: for the debug APK, Metro must be running.

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveAdbSerial } from './emulator-check/adb-serial.mjs';

const DEV_PKG = 'com.homeup.mobile.dev';
// Packages that take the link (apps/mobile/src/lib/dev-sign-in.ts isDevVariant).
const LINK_PKGS = [DEV_PKG, 'com.homeup.mobile.perf'];

function fail(msg) {
  console.error(`dev-sign-in: ${msg}`);
  process.exit(1);
}

// ── Arguments ────────────────────────────────────────────────────────────────
const argv = process.argv.slice(2);
const opts = {};
const positional = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '-h' || a === '--help') {
    console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1).filter((l, i, all) => all.slice(0, i + 1).every((x) => x.startsWith('//'))).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
    process.exit(0);
  }
  if (a === '--reset' || a === '--keep-cache') {
    opts[a.slice(2)] = true;
    continue;
  }
  if (a.startsWith('--')) {
    const v = argv[i + 1];
    if (!v || v.startsWith('--')) fail(`${a} needs a value`);
    opts[a.slice(2)] = v;
    i++;
  } else positional.push(a);
}
const preset = positional[0] ?? (opts.email ? null : 'dev');
if (preset && !['dev', 'demo', 'stress'].includes(preset)) fail(`unknown account "${preset}". Use dev, demo, stress or --email.`);
const pkg = opts.pkg ?? DEV_PKG;
if (opts.reset && preset !== 'demo' && preset !== 'stress') fail('--reset only works with the demo or stress account: dev-sign-in.mjs demo --reset');

// ── Env file ─────────────────────────────────────────────────────────────────
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
function findEnvFile() {
  if (process.env.DEV_SIGN_IN_ENV) return process.env.DEV_SIGN_IN_ENV;
  const own = join(repoRoot, '.env.local');
  if (existsSync(own)) return own;
  try {
    // A worktree shares the main checkout's .git folder; its parent has the env file.
    const common = execFileSync('git', ['-C', repoRoot, 'rev-parse', '--path-format=absolute', '--git-common-dir'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    const main = join(dirname(common), '.env.local');
    if (existsSync(main)) return main;
  } catch {
    // Not a git checkout: fall through.
  }
  return null;
}
// With no env file (a CI job), the same names come from the environment (HOUP-1041: the devbox phone
// job passes them as Actions secrets). A value in the file wins over the environment.
const ENV_KEYS = ['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'DEMO_ACCOUNT_EMAIL', 'CRON_SECRET', 'DEV_SIGN_IN_SERVER'];
const foundEnvFile = findEnvFile();
const envFile = foundEnvFile && existsSync(foundEnvFile) ? foundEnvFile : 'the environment';
const env = {};
for (const k of ENV_KEYS) if (process.env[k]) env[k] = process.env[k];
if (envFile !== 'the environment') {
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) env[m[1]] = m[2].trim().replace(/^"|"$/g, '');
  }
} else if (!env.SUPABASE_SERVICE_ROLE_KEY) {
  fail('no .env.local found and no SUPABASE_SERVICE_ROLE_KEY in the environment. Set DEV_SIGN_IN_ENV to the file.');
}
const supabaseUrl = (env.NEXT_PUBLIC_SUPABASE_URL ?? '').replace(/\/+$/, '');
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !serviceKey) fail(`${envFile} has no NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.`);

const demoEmail = env.DEMO_ACCOUNT_EMAIL || process.env.DEMO_ACCOUNT_EMAIL;
// The stress household's main person: the demo address with +stress (lib/demo-account/reset.ts).
const plusAddress = (address, tag) => {
  const [local, domain] = address.split('@');
  return `${local.split('+')[0]}+${tag}@${domain}`;
};
const email =
  opts.email ??
  (preset === 'demo'
    ? demoEmail
    : preset === 'stress'
      ? demoEmail && plusAddress(demoEmail, 'stress')
      : process.env.TEST_EMAIL || 'dev@homeup.test');
if (!email) fail(`no DEMO_ACCOUNT_EMAIL in ${envFile}. Add it there, or pass --email.`);

// ── Demo reset ───────────────────────────────────────────────────────────────
async function resetDemo() {
  const server = (opts.server ?? env.DEV_SIGN_IN_SERVER ?? 'https://homeup.vercel.app').replace(/\/+$/, '');
  const secret = env.CRON_SECRET;
  if (!secret) fail(`no CRON_SECRET in ${envFile}. --reset needs the server's cron secret.`);
  const which = preset === 'stress' ? 'stress' : 'demo';
  console.log(`Resetting the ${which} household on ${server}...`);
  let res;
  try {
    res = await fetch(`${server}/api/demo/${which === 'stress' ? 'stress-reset' : 'reset'}`, {
      headers: { Authorization: `Bearer ${secret}` },
      signal: AbortSignal.timeout(310_000),
    });
  } catch (e) {
    fail(`could not reach ${server}: ${e instanceof Error ? e.message : e}`);
  }
  const body = await res.json().catch(() => ({}));
  if (res.status === 401) fail(`${server} refused the reset: CRON_SECRET in ${envFile} does not match the server's.`);
  if (res.status === 404) fail(`${server} has no demo account.`);
  if (!res.ok || !body.ok) fail(`the reset failed (${res.status}): ${(body.errors ?? [body.error ?? 'no detail']).slice(0, 3).join('; ')}`);
  const rows = Object.values(body.rows ?? {}).reduce((n, v) => n + (typeof v === 'number' ? v : 0), 0);
  console.log(`${which === 'stress' ? 'Stress' : 'Demo'} household reset (${rows} rows).`);
}

// ── Device ───────────────────────────────────────────────────────────────────
// adb from PATH, else the Android SDK (ANDROID_HOME, or the default Windows install).
function findAdb() {
  const exe = process.platform === 'win32' ? 'adb.exe' : 'adb';
  const homes = [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Android', 'Sdk')];
  for (const home of homes) {
    if (home && existsSync(join(home, 'platform-tools', exe))) return join(home, 'platform-tools', exe);
  }
  return 'adb';
}
const ADB = findAdb();
function adbOut(args) {
  return execFileSync(ADB, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60_000 });
}
function devices() {
  return adbOut(['devices'])
    .split(/\r?\n/)
    .slice(1)
    .map((l) => l.trim().split(/\s+/))
    .filter(([serial, state]) => serial && state === 'device')
    .map(([serial]) => serial);
}
function avdName(serial) {
  if (!serial.startsWith('emulator-')) return null;
  try {
    return adbOut(['-s', serial, 'emu', 'avd', 'name']).split(/\r?\n/)[0].trim() || null;
  } catch {
    return null;
  }
}
// The phone by any adb name: USB serial or Wi-Fi (adb-serial.mjs, HOUP-1022).
let serial = opts.serial ? resolveAdbSerial(opts.serial, ADB) : opts.serial;
if (!serial) {
  let list;
  try {
    list = devices();
  } catch {
    fail(`adb did not answer (${ADB}). Set ANDROID_HOME to the Android SDK folder.`);
  }
  if (opts.avd) {
    serial = list.find((s) => avdName(s) === opts.avd);
    if (!serial) fail(`no running emulator named ${opts.avd}. Running: ${list.map((s) => `${s} (${avdName(s) ?? 'device'})`).join(', ') || 'none'}`);
  } else if (list.length === 1) {
    serial = list[0];
  } else {
    fail(
      list.length
        ? `more than one device. Pass --avd or --serial: ${list.map((s) => `${s} (${avdName(s) ?? 'device'})`).join(', ')}`
        : 'no device or emulator is connected.',
    );
  }
}
const adb = (...a) => adbOut(['-s', serial, ...a]);
if (!adb('shell', 'pm', 'list', 'packages', pkg).split(/\r?\n/).some((l) => l.trim() === `package:${pkg}`)) {
  fail(`${pkg} is not installed on ${serial}.`);
}
if (!LINK_PKGS.includes(pkg)) console.warn(`dev-sign-in: only ${LINK_PKGS.join(' and ')} accept the link. ${pkg} will ignore it.`);

if (opts.reset) await resetDemo();

// ── Token ────────────────────────────────────────────────────────────────────
let tokenHash;
try {
  const res = await fetch(`${supabaseUrl}/auth/v1/admin/generate_link`, {
    method: 'POST',
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'magiclink', email }),
    signal: AbortSignal.timeout(20_000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) fail(`the server refused a link for ${email}: ${body.msg ?? body.error_description ?? body.message ?? res.status}`);
  tokenHash = body.hashed_token ?? body.properties?.hashed_token;
} catch (e) {
  fail(`could not reach ${supabaseUrl}: ${e instanceof Error ? e.message : e}`);
}
if (!tokenHash || !/^[a-f0-9]+$/i.test(tokenHash)) fail('the server answered without a token hash.');

// ── Open the link ────────────────────────────────────────────────────────────
// The device clock marks where to start reading the app's log.
const since = adb('shell', 'date', "+'%m-%d %H:%M:%S.000'").trim();
const link = `mobile://dev-sign-in?token_hash=${tokenHash}&supabase=${encodeURIComponent(supabaseUrl)}`;
console.log(`Signing ${pkg} on ${serial} in as ${email}...`);
// adb shell joins its arguments into one remote command line: quote the link for that shell.
adb('shell', `am start -W -a android.intent.action.VIEW -d '${link}' ${pkg}`);

// ── Fresh start ──────────────────────────────────────────────────────────────
// The phone keeps its synced rows per household, not per person, with a
// "synced up to" mark. After a switch between two people of one household
// (dev and dev2), the cache still holds what the last person could see and
// the next pull only fetches newer changes, so rows go missing. Screens also
// keep the old household in memory. So the script stops the app, deletes its
// local data cache (HomeUp.db: synced rows, widget and snooze caches; the
// session and the server choice live elsewhere), and starts it again. run-as
// works because the dev build is debuggable. --keep-cache skips this.
function freshStart() {
  if (opts['keep-cache']) return;
  adb('shell', 'am', 'force-stop', pkg);
  try {
    adb('shell', `run-as ${pkg} rm -f files/SQLite/HomeUp.db files/SQLite/HomeUp.db-wal files/SQLite/HomeUp.db-shm files/SQLite/HomeUp.db-journal`);
  } catch (e) {
    console.warn(`dev-sign-in: could not clear the app's local cache (${String(e.stderr ?? e.message).trim()}). Rows from the last account may linger.`);
  }
  adb('shell', 'am', 'start', '-W', '-a', 'android.intent.action.VIEW', '-d', 'mobile://home', pkg);
  console.log('Restarted the app with a fresh local cache.');
}

// ── Wait for the app to say how it went ─────────────────────────────────────
const deadline = Date.now() + 90_000;
while (Date.now() < deadline) {
  await new Promise((r) => setTimeout(r, 2000));
  let log = '';
  try {
    log = adb('shell', `logcat -d -T '${since}' -s ReactNativeJS:V`);
  } catch {
    continue;
  }
  const ok = log.match(/\[dev-sign-in\] signed in as (\S+)/);
  if (ok) {
    console.log(`Signed in as ${ok[1]}.`);
    freshStart();
    process.exit(0);
  }
  const bad = log.match(/\[dev-sign-in\] failed: (.*)/);
  if (bad) fail(`the app said: ${bad[1].trim()}`);
}
fail('the app did not report back within 90 s. Look at the emulator: the app may still be loading its bundle.');
