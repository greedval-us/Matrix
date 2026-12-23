import { cp, glob, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript';

// Preserve the ESM directory structure. Electron resolves workers, protobufs,
// splash assets and the portable installer relative to each module's URL.
async function emit(file: string, destination: string) {
  const input = await readFile(file, 'utf8');
  // Emitted scripts are adjacent to main/ and shared/ within build/.
  const source = file.startsWith('scripts/') ? input.replaceAll("'../src/", "'../") : input;
  const result = ts.transpileModule(source, {
    fileName: file,
    reportDiagnostics: true,
    compilerOptions: {
      target: ts.ScriptTarget.ES2024,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      verbatimModuleSyntax: true,
      rewriteRelativeImportExtensions: true,
    },
  });
  for (const diagnostic of result.diagnostics ?? []) {
    if (diagnostic.category === ts.DiagnosticCategory.Error) {
      throw new Error(file + ' ' + ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'));
    }
  }
  await mkdir(path.dirname(destination), { recursive: true });
  await writeFile(destination, result.outputText);
}

for await (const file of glob('src/{main,shared}/**/*.ts')) {
  if (file.endsWith('.d.ts') || path.basename(file) === 'preload.ts') continue;
  await emit(file, path.join('build', path.relative('src', file)).replace(/\.ts$/, '.js'));
}
await cp('src/protos', 'build/protos', { recursive: true });
await emit('src/public/splash.ts', 'build/public/splash.js');
await cp('src/fonts/roboto/OFL.txt', 'build/public/Roboto-OFL.txt');
for (const asset of ['splash.html', 'matrix.ico', 'matrix.png']) {
  await cp(path.join('src/public', asset), path.join('build/public', asset));
}
for await (const file of glob('src/main/services/updates/*.ps1')) {
  await cp(file, path.join('build', path.relative('src', file)));
}
if (process.argv.includes('--visual')) {
  for (const name of ['checkVisuals', 'checkRendererMemory']) {
    await emit(`scripts/${name}.mts`, `build/scripts/${name}.mjs`);
  }
}
