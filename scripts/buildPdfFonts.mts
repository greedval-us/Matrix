import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';

// Keep the original glyphs. The renderer only needs these three Roboto faces.
const directory = new URL('../.cache/pdf/', import.meta.url);
await mkdir(directory, { recursive: true });
for (const face of ['Regular', 'Medium', 'Italic']) {
  const name = 'Roboto-' + face;
  const bytes = await readFile(new URL('../src/fonts/roboto/' + name + '.ttf', import.meta.url));
  const gzip = gzipSync(bytes, { level: 9 });
  const source = "const data: string = '" + gzip.toString('base64') + "';\nexport default data;\n";
  await writeFile(new URL(name + '.ts', directory), source);
}
