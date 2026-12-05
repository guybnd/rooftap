import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SHIPPED_ABIS, checkAarLibs, checkBuildLibs, findPrebuiltAars } from './native-libs.mjs';
import { zipEntries } from './zip-entries.mjs';

const mobile = fileURLToPath(new URL('../..', import.meta.url));
const repoRoot = join(mobile, '..', '..');

// A minimal zip writer for the fixture: entry names only, no file data.
function writeZip(file, names) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const name of names) {
    const n = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(n.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(n.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, n);
    centrals.push(central, n);
    offset += 30 + n.length;
  }
  const dir = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(names.length, 8);
  eocd.writeUInt16LE(names.length, 10);
  eocd.writeUInt32LE(dir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  writeFileSync(file, Buffer.concat([...locals, dir, eocd]));
}

describe('zipEntries', () => {
  it('lists the names in a zip', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'zip-')), 'a.zip');
    writeZip(file, ['base/lib/arm64-v8a/libexpo-sqlite.so', 'base/dex/classes.dex']);
    expect(zipEntries(file)).toEqual(['base/lib/arm64-v8a/libexpo-sqlite.so', 'base/dex/classes.dex']);
  });
});

describe('checkBuildLibs', () => {
  const full = (prefix) =>
    SHIPPED_ABIS.flatMap((abi) => [`${prefix}lib/${abi}/libexpo-sqlite.so`, `${prefix}lib/${abi}/libhermes.so`]);

  it('passes a bundle with every library for every ABI', () => {
    expect(checkBuildLibs(full('base/'), { abis: SHIPPED_ABIS })).toEqual([]);
    expect(checkBuildLibs(full(''), { abis: SHIPPED_ABIS })).toEqual([]);
  });

  it('catches the expo-sqlite 57.0.5 shape: arm64 only', () => {
    const entries = full('base/').filter((e) => !/(armeabi-v7a|x86_64)\/libexpo-sqlite/.test(e));
    expect(checkBuildLibs(entries, { abis: SHIPPED_ABIS })).toEqual([
      'armeabi-v7a: missing libexpo-sqlite.so',
      'x86_64: missing libexpo-sqlite.so',
    ]);
  });

  it('catches an ABI with no native code and a library one ABI lacks', () => {
    const entries = ['lib/x86_64/libexpo-sqlite.so', 'lib/x86_64/libfoo.so'];
    expect(checkBuildLibs(entries, { abis: ['x86_64', 'arm64-v8a'] })).toEqual(['arm64-v8a: no native libraries at all']);
    const uneven = ['lib/x86_64/libexpo-sqlite.so', 'lib/x86_64/libfoo.so', 'lib/arm64-v8a/libexpo-sqlite.so'];
    expect(checkBuildLibs(uneven, { abis: ['x86_64', 'arm64-v8a'] })).toEqual([
      'arm64-v8a: missing libfoo.so (other ABIs have it)',
    ]);
  });
});

describe('prebuilt Expo module AARs', () => {
  it('flags an AAR with native code for arm64 only', () => {
    expect(checkAarLibs(['classes.jar', 'jni/arm64-v8a/libexpo-sqlite.so'])).toEqual([
      'armeabi-v7a: missing libexpo-sqlite.so',
      'x86_64: missing libexpo-sqlite.so',
    ]);
    expect(checkAarLibs(['classes.jar'])).toEqual([]);
  });

  // Gradle links these AARs as they are, so one with native code for some
  // ABIs only builds fine and crashes on the others. This runs on the
  // installed node_modules, so a dependency bump that brings one in fails here.
  it('every installed prebuilt AAR has native code for every shipped ABI', () => {
    const aars = findPrebuiltAars([join(repoRoot, 'node_modules'), join(mobile, 'node_modules')]);
    expect(aars.map((a) => a.pkg)).toContain('expo-sqlite');
    const problems = aars.flatMap(({ pkg, aar }) => checkAarLibs(zipEntries(aar)).map((p) => `${pkg}: ${p}`));
    expect(problems).toEqual([]);
  });

  it('installs one expo-sqlite, so autolinking cannot pick a stale copy', () => {
    const lock = JSON.parse(readFileSync(join(repoRoot, 'package-lock.json'), 'utf8'));
    const copies = Object.keys(lock.packages).filter((k) => k.endsWith('node_modules/expo-sqlite'));
    expect(copies).toEqual(['node_modules/expo-sqlite']);
  });
});
