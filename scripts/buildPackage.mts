import { X509Certificate } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { build, type Configuration } from 'electron-builder';
import { BUNDLED_CA_FILENAME } from '../src/shared/constants/serverConfig.ts';

const [mode, caPath, ...extraArgs] = process.argv.slice(2);
const targets = {
  default: {},
  win: { win: ['nsis', 'portable'] },
  linux: { linux: ['AppImage'] },
  portable: { win: ['portable:x64'] },
};
function isTarget(value: string | undefined): value is keyof typeof targets {
  return value !== undefined && Object.hasOwn(targets, value);
}

if (!isTarget(mode) || !caPath || extraArgs.length) {
  throw new Error(
    'Pass one public CA certificate: npm run build:portable -- /path/to/server-ca.crt',
  );
}

const source = path.resolve(caPath);
const pem = (await readFile(source, 'utf8')).trim();
const singleCertificate =
  /^-----BEGIN CERTIFICATE-----\r?\n[A-Za-z0-9+/=\r\n]+-----END CERTIFICATE-----$/;
if (!singleCertificate.test(pem) || !new X509Certificate(pem).ca) {
  throw new Error('The build requires one public PEM CA certificate.');
}

const { version, build: packaging }: { version: string; build: Configuration } = JSON.parse(
  await readFile(new URL('../package.json', import.meta.url), 'utf8'),
);
const resources = packaging.extraResources ?? [];
const config: Configuration = {
  ...packaging,
  ...(mode === 'portable' && {
    directories: { ...packaging.directories, output: `dist/portable-${version}` },
  }),
  extraResources: [
    ...(Array.isArray(resources) ? resources : [resources]),
    { from: source, to: BUNDLED_CA_FILENAME },
  ],
};

await build({ ...targets[mode], config, publish: 'never' });
