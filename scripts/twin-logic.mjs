// Finds screen logic that the web app and the phone app each wrote out: the
// statements inside a component or hook that read the same on both sides
// (state, memos, handlers, conditions), with the markup left out.
//
//   node scripts/twin-logic.mjs            the web files with the most, and their phone file
//   node scripts/twin-logic.mjs --baseline the counts, as twin-logic-baseline.ts holds them
//   node scripts/twin-logic.mjs money-view the statements of the files whose path holds that word
//
// apps/web/src/lib/twin-logic.test.ts counts them and only lets the count shrink.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** Shorter statements ("setOpen(false);") are the same by chance. */
const MIN_CHARS = 60;

function sourceFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return ['test', 'api', 'icons'].includes(e.name) ? [] : sourceFiles(full);
    return /\.tsx?$/.test(e.name) && !/\.(test|stories|d)\.tsx?$/.test(e.name) ? [full] : [];
  });
}

/** Forward slashes on Windows too, so the baseline reads the same. */
const rel = (root, f) => path.relative(root, f).split(path.sep).join('/');

const printer = ts.createPrinter({ removeComments: true });

/** Each app's own names for the same thing, so a difference in those alone does not hide a copy. */
function even(text) {
  return text
    .replace(/\bReact\.(use[A-Z]\w*)/g, '$1')
    .replace(/["`]/g, "'")
    .replace(/\bonPress\b/g, 'onClick')
    .replace(/\b(getCurrentSupabaseClient|createClient)\b/g, 'getClient')
    .replace(/\s+/g, ' ')
    .replace(/,(?= ?[\])}])/g, '')
    .replace(/ (?=[\])}])|(?<=[[({]) /g, '');
}

const isJsx = (n) => ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n) || ts.isJsxFragment(n);
const holdsJsx = (n) => isJsx(n) || !!ts.forEachChild(n, (c) => holdsJsx(c) || undefined);

const REACT_HOOKS = /^(React\.)?use(State|Memo|Callback|Effect|LayoutEffect|Ref|Reducer)$/;
const holdsFunction = (n) => (ts.isFunctionLike(n) ? true : !!ts.forEachChild(n, (c) => holdsFunction(c) || undefined));

/**
 * Naming what a shared hook returns, or parts of an object, is how a screen
 * binds to core, so both apps may write that line: `const page = useSetupPage({ groupId })`.
 */
function isBinding(node) {
  if (!ts.isVariableStatement(node)) return false;
  return node.declarationList.declarations.every(({ initializer: from }) => {
    if (!from) return false;
    if (ts.isIdentifier(from) || ts.isPropertyAccessExpression(from)) return true;
    if (!ts.isCallExpression(from) || holdsFunction(from)) return false;
    const name = from.expression.getText();
    return /(^|\.)use[A-Z]\w*$/.test(name) && !REACT_HOOKS.test(name);
  });
}

/** The logic statements of one file: whole statements without markup, inside its functions. */
export function logicStatements(file, source) {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out = [];
  const add = (node) => {
    const text = even(printer.printNode(ts.EmitHint.Unspecified, node, sf));
    if (text.length >= MIN_CHARS && !isBinding(node)) out.push(text);
  };
  const visit = (node, inside) => {
    if (inside && ts.isStatement(node) && !ts.isBlock(node)) {
      if (!holdsJsx(node)) return add(node);
      if (ts.isReturnStatement(node)) return visitJsx(node);
    }
    ts.forEachChild(node, (c) => visit(c, inside || ts.isFunctionLike(node)));
  };
  // In markup only the functions with a body of statements count (a handler), not its one-line props.
  const visitJsx = (node) => {
    if (ts.isFunctionLike(node) && node.body && ts.isBlock(node.body)) return visit(node.body, true);
    ts.forEachChild(node, visitJsx);
  };
  visit(sf, false);
  return out;
}

/** Per web file: the statements that some phone file has too, and the phone file with most of them. */
export function twinLogic(root = ROOT) {
  const phone = new Map();
  for (const f of sourceFiles(path.join(root, 'apps/mobile/src'))) {
    for (const s of new Set(logicStatements(f, fs.readFileSync(f, 'utf8')))) phone.set(s, [...(phone.get(s) ?? []), rel(root, f)]);
  }
  return sourceFiles(path.join(root, 'apps/web/src')).flatMap((f) => {
    const statements = [...new Set(logicStatements(f, fs.readFileSync(f, 'utf8')))].filter((s) => phone.has(s));
    if (!statements.length) return [];
    const votes = {};
    for (const s of statements) for (const p of phone.get(s)) votes[p] = (votes[p] ?? 0) + 1;
    const twin = Object.entries(votes).sort((a, b) => b[1] - a[1])[0][0];
    return [{ file: rel(root, f), twin, statements, chars: statements.reduce((n, s) => n + s.length, 0) }];
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const word = process.argv[2];
  const files = twinLogic().sort((a, b) => b.chars - a.chars);
  if (word === '--baseline') {
    const rows = files.sort((a, b) => (a.file < b.file ? -1 : 1)).map((f) => `  '${f.file}': ${f.statements.length},`);
    console.log(rows.join('\n'));
  } else if (word) for (const f of files.filter((x) => x.file.includes(word))) console.log(`${f.file}  <->  ${f.twin}\n${f.statements.map((s) => `  - ${s}`).join('\n')}\n`);
  else {
    for (const f of files.slice(0, 40)) console.log(`${String(f.statements.length).padStart(4)} ${String(f.chars).padStart(6)}  ${f.file}  <->  ${f.twin}`);
    console.log(`${files.reduce((n, f) => n + f.statements.length, 0)} statements in ${files.length} files`);
  }
}
