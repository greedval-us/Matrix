import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { posix as path } from 'node:path';
import test from 'node:test';
import { parse } from 'vue/compiler-sfc';
import ts from 'typescript';

function imports(file: string) {
  const source = readFileSync(file, 'utf8');
  const { script, scriptSetup } = file.endsWith('.vue') ? parse(source, { filename: file }).descriptor : {};
  const code = file.endsWith('.vue') ? [script?.content, scriptSetup?.content].join('\n') : source;
  return ts.preProcessFile(code, true, true).importedFiles.map(({ fileName }) => fileName);
}

function allowed(file: string, specifier: string) {
  const target = specifier.startsWith('.') ? path.join(path.dirname(file), specifier)
    : specifier.replace(/^@\//, 'src/');
  if (file.startsWith('src/main/services/files/') && target.startsWith('src/main/')) {
    return target.startsWith('src/main/services/files/');
  }
  if (file.startsWith('src/main/')) return !target.startsWith('src/renderer/');
  if (isBuiltin(target) || /^(electron|@grpc)(\/|$)/.test(target) || target.startsWith('src/main/')) return false;
  if (file.startsWith('src/shared/')) return !/^(src\/renderer\/|vue$|pinia$)/.test(target);
  if (file.startsWith('src/renderer/services/')) {
    if (/^(src\/renderer\/(stores|components|views|composables)\/|(@vue|vue|pinia)(\/|$))/.test(target)) return false;
    if (file.startsWith('src/renderer/services/report/') && !file.endsWith('/ReportService.ts')) {
      return !target.startsWith('src/renderer/infrastructure/') &&
        !/^src\/renderer\/services\/(SearchService|report\/ReportService)(\.|$)/.test(target);
    }
  }
  return true;
}

test('shared file transfers stay independent of feature services', () => {
  const file = 'src/main/services/files/saveDownload.ts';
  assert.equal(allowed(file, '../records/recordsLocalFiles.ts'), false);
  assert.equal(allowed(file, '../search/SearchSession.ts'), false);
  assert.equal(allowed(file, 'node:stream/promises'), true);
});

test('report collection uses injected search and stays independent of Vue and desktop adapters', () => {
  const file = 'src/renderer/services/report/collectReport.ts';
  for (const name of ['vue', '@vue/reactivity', 'pinia', '../../composables/useIndexStatus',
    '../../infrastructure/desktopApi.ts', '../SearchService', './ReportService.ts']) {
    assert.equal(allowed(file, name), false, name);
  }
  assert.equal(allowed(file, './reportAccumulator.ts'), true);
});

test('IPC separates main and renderer, and renderer services are independent of UI stores', () => {
  const violations = [];
  for (const entry of globSync('src/{main,renderer,shared}/**/*.{js,mjs,cjs,ts,mts,cts,vue}')) {
    const file = entry.replaceAll('\\', '/');
    for (const name of imports(file)) if (!allowed(file, name)) violations.push(`${file} -> ${name}`);
  }
  assert.deepEqual(violations, []);
});

// Vue expressions live outside the script blocks, including event handlers.
function* typeScriptBlocks(file: string) {
  const source = readFileSync(file, 'utf8');
  if (!file.endsWith('.vue')) {
    yield { code: source, start: 1 };
    return;
  }
  const { script, scriptSetup, template } = parse(source, { filename: file }).descriptor;
  for (const block of [script, scriptSetup]) {
    if (block) yield { code: block.content, start: block.loc.start.line };
  }
  if (!template?.ast) return;
  const pending = [...template.ast.children];
  while (pending.length) {
    const node = pending.pop();
    if (!node) continue;
    if ('props' in node) {
      for (const prop of node.props) {
        if ('exp' in prop && prop.exp) yield { code: prop.exp.loc.source, start: prop.exp.loc.start.line };
      }
      pending.push(...node.children);
    } else if ('content' in node && typeof node.content === 'object') {
      yield { code: node.content.loc.source, start: node.content.loc.start.line };
    }
  }
}

test('application, scripts and fixtures narrow values without unchecked assertions or any', () => {
  const violations: string[] = [];
  function inspectBlock(file: string, code: string, start: number) {
    const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest);
    function inspect(node: ts.Node) {
      if (node.kind === ts.SyntaxKind.AnyKeyword || ts.isNonNullExpression(node) ||
          (ts.isPropertyDeclaration(node) && node.exclamationToken) ||
          ((ts.isAsExpression(node) || ts.isTypeAssertionExpression(node)) && node.type.getText(source) !== 'const')) {
        const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
        violations.push(`${file}:${line + start}`);
      }
      ts.forEachChild(node, inspect);
    }
    inspect(source);
  }
  for (const file of globSync(['{src,scripts,tests}/**/*.{ts,mts,cts,vue}', '*.{ts,mts,cts}'])) {
    for (const { code, start } of typeScriptBlocks(file)) inspectBlock(file, code, start);
  }
  assert.deepEqual(violations, []);
});
