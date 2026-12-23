import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { backupPathFor, runMarkers } from './portablePaths.ts';
import { digest, verifyIntegrity } from './releaseDigest.ts';

export interface InstallFile {
  filePath: string;
  sha256: string;
  size: number;
}

interface LaunchSettings {
  executablePath: string;
  processId: number;
  launcherPid: number;
  exitTimeoutMs: number;
  startupTimeoutMs: number;
  startupStabilityMs: number;
}

function isWithin(parent: string, child: string) {
  const relative = path.relative(parent, child);
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
}

export async function createInstallPlan({ filePath, sha256, size }: InstallFile,
  launcher: string, profile: string, settings: LaunchSettings) {
  if (typeof filePath !== 'string' || !path.isAbsolute(filePath)
    || typeof sha256 !== 'string' || !/^[a-f\d]{64}$/i.test(sha256)
    || !Number.isSafeInteger(size) || size <= 0) throw new Error('Invalid portable update file metadata.');
  const targetPath = await fs.realpath(launcher);
  const sourcePath = await fs.realpath(filePath);
  if (sourcePath.toLowerCase() === targetPath.toLowerCase()) throw new Error('The original portable EXE cannot be the update source.');
  const originalStat = await fs.lstat(launcher);
  if (!originalStat.isFile() || originalStat.isSymbolicLink()) throw new Error('The original portable EXE must be a regular file.');
  const expected = { sha256: sha256.toLowerCase(), size };
  await verifyIntegrity(sourcePath, expected);
  await fs.access(targetPath, constants.W_OK);

  const userData = await fs.realpath(profile);
  const executableDirectory = path.dirname(await fs.realpath(settings.executablePath));
  if (isWithin(executableDirectory, userData)) throw new Error('Updater data must be outside the temporary app extraction.');
  const id = randomUUID();
  const runDirectory = path.join(userData, 'updates', `install-${id}`);
  const candidatePath = path.join(path.dirname(targetPath), `.matrix-update-${id}.exe`);
  const config = {
    protocolVersion: 2,
    targetPath, candidatePath, backupPath: backupPathFor(targetPath, id),
    failedPath: path.join(path.dirname(targetPath), `.matrix-failed-${id}.exe`),
    ...expected, originalSha256: await digest(targetPath),
    processId: settings.processId, launcherPid: settings.launcherPid, exitTimeoutMs: settings.exitTimeoutMs,
    userDataPath: userData, startupTimeoutMs: settings.startupTimeoutMs, startupStabilityMs: settings.startupStabilityMs,
    token: randomUUID(), ...runMarkers(runDirectory),
  };
  return { config, runDirectory, sourcePath };
}

export type InstallPlan = Awaited<ReturnType<typeof createInstallPlan>>;

// Only a successful handshake transfers ownership of the candidate to the helper.
export async function handoffCandidate({ config, runDirectory, sourcePath }: InstallPlan, launch: () => Promise<void>) {
  const { candidatePath } = config;
  await fs.mkdir(runDirectory, { recursive: true });
  // Copying onto the target volume is also the writable-directory and disk-space preflight.
  await fs.copyFile(sourcePath, candidatePath, constants.COPYFILE_EXCL);
  try {
    await verifyIntegrity(candidatePath, config);
    await launch();
  } catch (error) {
    await fs.unlink(candidatePath).catch(() => {});
    throw error;
  }
}
