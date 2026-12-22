// The Tell line (AskLine, and the Filed card that holds it) sits low on its
// page, where the keyboard would cover it while you type (HOUP-1056, seen on
// the emulator). Every page that shows one scrolls with the keyboard.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const APP = path.resolve(__dirname, '../app');
const pages = (readdirSync(APP, { recursive: true }) as string[]).filter((f) => f.endsWith('.tsx'));

describe('pages with a Tell line', () => {
  it('scroll it clear of the keyboard', () => {
    const withLine = pages.filter((f) => /<(AskLine|FiledCard)\b/.test(readFileSync(path.join(APP, f), 'utf8')));
    expect(withLine.length).toBeGreaterThan(0);
    const covered = withLine.filter((f) => !/<KeyboardAwareScrollView\b|renderScrollComponent=\{KeyboardAwareScrollView\}/.test(readFileSync(path.join(APP, f), 'utf8')));
    expect(covered).toEqual([]);
  });
});
