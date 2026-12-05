// Fails when a built APK or AAB lacks a native library for one of its ABIs.
// scripts/build-android.ps1 and scripts/emulator-check/build-debug.ps1 run it
// after every build.
//
//   node check-build.mjs <app.apk|app.aab> --abis arm64-v8a,armeabi-v7a,x86_64
import { checkBuildLibs, libsByAbi } from './native-libs.mjs';
import { zipEntries } from './zip-entries.mjs';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const abiFlag = args.indexOf('--abis');
if (!file || abiFlag < 0 || !args[abiFlag + 1]) {
  console.error('Usage: node check-build.mjs <app.apk|app.aab> --abis <abi,abi,...>');
  process.exit(2);
}
const abis = args[abiFlag + 1].split(',').map((s) => s.trim()).filter(Boolean);

const entries = zipEntries(file);
const problems = checkBuildLibs(entries, { abis });
if (problems.length) {
  console.error(`Native library check FAILED for ${file}:`);
  for (const p of problems) console.error(`  - ${p}`);
  console.error('The app crashes on these ABIs. Do not ship this build.');
  process.exit(1);
}
const byAbi = libsByAbi(entries);
console.log(`Native library check passed: ${abis.map((a) => `${a} (${byAbi.get(a).size} libs)`).join(', ')}`);
