import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { PortableEnvironment } from '../../../src/main/services/updates/portableAcknowledgement.ts';
import { configureProfilePaths } from '../../../src/main/profilePaths.ts';
import { cleanupLegacyPortableBackup } from '../../../src/main/services/updates/legacyPortableBackup.ts';

test('branded builds keep the existing profile and respect explicit profile paths', async (t) => {
  const appData = await mkdtemp(path.join(tmpdir(), 'model-404-profile-'));
  t.after(() => rm(appData, { recursive: true, force: true }));
  const configured = new Map<string, string>();
  let explicit = '';
  const app = {
    commandLine: { getSwitchValue: (key: string) => key === 'user-data-dir' ? explicit : '' },
    getPath: (key: string) => { assert.equal(key, 'appData'); return appData; },
    setPath: (key: string, value: string) => configured.set(key, value),
  };
  configureProfilePaths(app);
  assert.deepEqual(Object.fromEntries(configured), {
    userData: path.join(appData, 'matrix'),
    sessionData: path.join(appData, 'matrix'),
  });
  await access(path.join(appData, 'matrix'));
  explicit = path.resolve('custom-profile');
  configured.clear();
  configureProfilePaths(app);
  assert.equal(configured.size, 0);
});

const digest = (bytes: string) => createHash('sha256').update(bytes).digest('hex');

async function legacyFixture(t: test.TestContext) {
  const directory = await mkdtemp(path.join(tmpdir(), 'model-404-legacy-update-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const target = path.join(directory, 'Matrix old name.exe');
  const updates = path.join(directory, 'updates');
  const installed = 'new version';
  const original = 'old version';
  await writeFile(target, installed);
  async function record(overrides: Record<string, unknown> = {}) {
    const id = randomUUID();
    const run = path.join(updates, `install-${id}`);
    const backupPath = path.join(directory, `.matrix-backup-${id}.exe`);
    await mkdir(run, { recursive: true });
    await writeFile(path.join(run, 'complete'), 'complete');
    await writeFile(backupPath, original);
    await writeFile(path.join(run, 'install.json'), JSON.stringify({
      targetPath: target, backupPath, size: installed.length, sha256: digest(installed),
      originalSha256: digest(original), ...overrides,
    }));
    return { backupPath, run };
  }

  const options: PortableEnvironment = { app: { isPackaged: true, getPath: () => directory }, platform: 'win32',
    environment: { PORTABLE_EXECUTABLE_FILE: target } };
  return { target, options, record };
}

test('the first branded launch removes only the completed legacy backup matching the installed EXE', async (t) => {
  const { target, options, record } = await legacyFixture(t);
  const historical = await record({ sha256: digest('historical release') });
  const newProtocol = await record({ protocolVersion: 2 });
  const intended = await record();
  assert.equal(await cleanupLegacyPortableBackup(options), true);
  await assert.rejects(access(intended.backupPath), { code: 'ENOENT' });
  await Promise.all([access(historical.backupPath), access(newProtocol.backupPath), access(target)]);
  assert.equal(await cleanupLegacyPortableBackup(options), false);
});

test('cancelled, failed and incomplete installation runs retain their backups', async t => {
  const { options, record } = await legacyFixture(t);
  const backups = [];
  for (const marker of ['cancel', 'error.txt', 'complete']) {
    const { backupPath, run } = await record();
    await writeFile(path.join(run, marker), 'invalid!');
    backups.push(backupPath);
  }
  assert.equal(await cleanupLegacyPortableBackup(options), false);
  for (const file of backups) await access(file);
});

test('invalid or changed legacy metadata never authorizes removal of a backup', async t => {
  const { target, options, record } = await legacyFixture(t);
  const backups = [];
  for (const overrides of [{ ackPath: null }, { backupPath: target }, { targetPath: 'relative.exe' },
    { size: 0 }, { sha256: ['bad'] }, { originalSha256: digest('different') }]) {
    backups.push((await record(overrides)).backupPath);
  }
  for (const text of ['{', 'null', ' '.repeat(8193)]) {
    const { run, backupPath } = await record();
    await writeFile(path.join(run, 'install.json'), text);
    backups.push(backupPath);
  }
  assert.equal(await cleanupLegacyPortableBackup(options), false);
  for (const file of [...backups, target]) await access(file);
});
