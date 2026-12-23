import { lstat, readFile, readdir, realpath, unlink } from 'node:fs/promises';
import path from 'node:path';
import { digest, isSha256 } from './releaseDigest.ts';
import { backupPathFor, CONFIG_FILE, runId, runMarkers } from './portablePaths.ts';
import type { PortableEnvironment } from './portableAcknowledgement.ts';

interface Installation {
  target: string;
  size: number;
  updates: string;
}

async function fileInfo(filename: string) {
  try { return await lstat(filename); }
  catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null;
    throw error;
  }
}

async function locateInstallation({ app, platform = process.platform, environment = process.env }: PortableEnvironment) {
  const launcher = environment.PORTABLE_EXECUTABLE_FILE;
  if (platform !== 'win32' || !app?.isPackaged || !launcher) return;
  if (!path.isAbsolute(launcher) || path.extname(launcher).toLowerCase() !== '.exe') return;
  const info = await fileInfo(launcher);
  if (!info?.isFile()) return;
  const updates = path.join(await realpath(app.getPath('userData')), 'updates');
  if (!(await fileInfo(updates))?.isDirectory()) return;
  return { target: await realpath(launcher), size: info.size, updates };
}

async function completedRun(directory: string) {
  const { successPath, errorPath, cancelPath } = runMarkers(directory);
  const marker = await fileInfo(successPath);
  if (!marker?.isFile() || marker.size !== 8 || await fileInfo(errorPath) || await fileInfo(cancelPath)) return false;
  return await readFile(successPath, 'utf8') === 'complete';
}

function samePath(value: unknown, expected: string) {
  return typeof value === 'string' && path.isAbsolute(value)
    && path.normalize(value).toLowerCase() === expected.toLowerCase();
}

function legacyHashes(value: unknown, installation: Installation, backup: string) {
  if (!value || typeof value !== 'object' || 'protocolVersion' in value || 'ackPath' in value) return;
  if (!('targetPath' in value) || !samePath(value.targetPath, installation.target)) return;
  if (!('backupPath' in value) || !samePath(value.backupPath, backup)) return;
  if (!('size' in value) || value.size !== installation.size) return;
  if (!('sha256' in value) || !isSha256(value.sha256)) return;
  if (!('originalSha256' in value) || !isSha256(value.originalSha256)) return;
  if (value.sha256 === value.originalSha256) return;
  return { installed: value.sha256, original: value.originalSha256 };
}

async function readCandidate(installation: Installation, directory: string, id: string) {
  const config = path.join(directory, CONFIG_FILE);
  const info = await fileInfo(config);
  if (!info?.isFile() || info.size > 8192 || !(await completedRun(directory))) return;
  const backup = backupPathFor(installation.target, id);
  let value: unknown;
  try { value = JSON.parse(await readFile(config, 'utf8')); }
  catch { return; }
  const hashes = legacyHashes(value, installation, backup);
  if (!hashes || !(await fileInfo(backup))?.isFile()) return;
  return { backup, ...hashes };
}

// Delete only the derived path for a completed legacy run with both file hashes confirmed.
export async function cleanupLegacyPortableBackup(options: PortableEnvironment = {}) {
  const installation = await locateInstallation(options);
  if (!installation) return false;
  let installedHash: string | undefined;
  for (const entry of await readdir(installation.updates, { withFileTypes: true })) {
    const id = runId(entry.name);
    if (!entry.isDirectory() || !id) continue;
    const candidate = await readCandidate(installation, path.join(installation.updates, entry.name), id);
    if (!candidate) continue;
    installedHash ??= await digest(installation.target);
    if (installedHash !== candidate.installed || await digest(candidate.backup) !== candidate.original) continue;
    await unlink(candidate.backup);
    return true;
  }
  return false;
}
