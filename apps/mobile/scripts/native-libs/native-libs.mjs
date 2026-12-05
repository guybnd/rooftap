// Native library checks for Android builds.
//
// Why: expo-sqlite 57.0.5 and 57.0.6 shipped a prebuilt AAR with
// libexpo-sqlite.so for arm64-v8a only. Every APK or AAB built from them had
// no database library for armeabi-v7a, x86 or x86_64, and the app crashed on
// Home there (NoClassDefFoundError: expo.modules.sqlite.NativeDatabaseBinding).
// Nothing failed at build time. These checks make that a build error.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { zipEntries } from './zip-entries.mjs';

/** The ABIs the Play bundle ships (scripts/build-android.ps1 -Bundle). */
export const SHIPPED_ABIS = ['arm64-v8a', 'armeabi-v7a', 'x86_64'];

/** Libraries the app cannot start without. */
export const REQUIRED_LIBS = ['libexpo-sqlite.so'];

/**
 * Groups the .so files in a zip's entry list by ABI. Handles APK
 * (`lib/<abi>/x.so`), AAB (`base/lib/<abi>/x.so`) and AAR (`jni/<abi>/x.so`).
 * @param {string[]} entries
 * @returns {Map<string, Set<string>>}
 */
export function libsByAbi(entries) {
  const byAbi = new Map();
  for (const name of entries) {
    const m = /^(?:[^/]+\/)?(?:lib|jni)\/([^/]+)\/([^/]+\.so)$/.exec(name);
    if (!m) continue;
    const [, abi, lib] = m;
    if (!byAbi.has(abi)) byAbi.set(abi, new Set());
    byAbi.get(abi).add(lib);
  }
  return byAbi;
}

/**
 * Problems with a built APK or AAB: an expected ABI with no native code, a
 * required library missing for an ABI, or a library present for one ABI and
 * missing for another (the shape of the expo-sqlite bug).
 * @param {string[]} entries
 * @param {{ abis: string[], required?: string[] }} opts
 * @returns {string[]}
 */
export function checkBuildLibs(entries, { abis, required = REQUIRED_LIBS }) {
  const byAbi = libsByAbi(entries);
  const problems = [];
  const all = new Set();
  for (const abi of abis) for (const lib of byAbi.get(abi) ?? []) all.add(lib);
  for (const abi of abis) {
    const libs = byAbi.get(abi);
    if (!libs) {
      problems.push(`${abi}: no native libraries at all`);
      continue;
    }
    for (const lib of required) if (!libs.has(lib)) problems.push(`${abi}: missing ${lib}`);
    for (const lib of all) {
      if (!libs.has(lib) && !required.includes(lib)) problems.push(`${abi}: missing ${lib} (other ABIs have it)`);
    }
  }
  return problems;
}

/**
 * Problems with a prebuilt AAR: native code for some shipped ABIs only.
 * An AAR with no native code at all is fine.
 * @param {string[]} entries
 * @param {string[]} [abis]
 */
export function checkAarLibs(entries, abis = SHIPPED_ABIS) {
  const byAbi = libsByAbi(entries);
  if (byAbi.size === 0) return [];
  const all = new Set([...byAbi.values()].flatMap((s) => [...s]));
  const problems = [];
  for (const abi of abis) {
    const libs = byAbi.get(abi) ?? new Set();
    for (const lib of all) if (!libs.has(lib)) problems.push(`${abi}: missing ${lib}`);
  }
  return problems;
}

/**
 * The prebuilt AARs that Expo modules in these node_modules folders publish
 * (expo-module.config.json `android.publication`). Gradle uses these instead of
 * building the module from source unless a module-specific property opts out.
 * @param {string[]} nodeModulesDirs
 * @returns {{ pkg: string, aar: string }[]}
 */
export function findPrebuiltAars(nodeModulesDirs) {
  const found = [];
  for (const dir of nodeModulesDirs) {
    if (!existsSync(dir)) continue;
    const pkgDirs = [];
    for (const name of readdirSync(dir)) {
      if (name.startsWith('.')) continue;
      if (name.startsWith('@')) {
        for (const sub of readdirSync(join(dir, name))) pkgDirs.push([`${name}/${sub}`, join(dir, name, sub)]);
      } else {
        pkgDirs.push([name, join(dir, name)]);
      }
    }
    for (const [pkg, pkgDir] of pkgDirs) {
      const configFile = join(pkgDir, 'expo-module.config.json');
      if (!existsSync(configFile)) continue;
      const pub = JSON.parse(readFileSync(configFile, 'utf8')).android?.publication;
      if (!pub) continue;
      const aar = join(
        pkgDir,
        pub.repository,
        ...pub.groupId.split('.'),
        pub.artifactId,
        pub.version,
        `${pub.artifactId}-${pub.version}.aar`,
      );
      if (existsSync(aar)) found.push({ pkg, aar });
    }
  }
  return found;
}
