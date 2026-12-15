import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { posix as path } from 'node:path';
import test from 'node:test';
import { parse } from 'vue/compiler-sfc';
import ts from 'typescript';

function imports(file) {
  const source = readFileSync(file, 'utf8');
  const { script, scriptSetup } = file.endsWith('.vue') ? parse(source, { filename: file }).descriptor : {};
  const code = file.endsWith('.vue') ? [script?.content, scriptSetup?.content].join('\n') : source;
  return ts.preProcessFile(code, true, true).importedFiles.map(({ fileName }) => fileName);
}

function allowed(file, specifier) {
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
    if (file.startsWith('src/renderer/services/report/') && !file.endsWith('/ReportService.js')) {
      return !target.startsWith('src/renderer/infrastructure/') &&
        !/^src\/renderer\/services\/(SearchService|report\/ReportService)(\.|$)/.test(target);
    }
  }
  return true;
}

test('shared file transfers stay independent of feature services', () => {
  const file = 'src/main/services/files/saveDownload.js';
  assert.equal(allowed(file, '../records/recordsLocalFiles.js'), false);
  assert.equal(allowed(file, '../search/SearchSession.js'), false);
  assert.equal(allowed(file, 'node:stream/promises'), true);
});

test('report collection uses injected search and stays independent of Vue and desktop adapters', () => {
  const file = 'src/renderer/services/report/collectReport.ts';
  for (const name of ['vue', '@vue/reactivity', 'pinia', '../../composables/useIndexStatus',
    '../../infrastructure/desktopApi.js', '../SearchService', './ReportService.js']) {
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
