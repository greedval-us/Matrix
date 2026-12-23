import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { runMarkers, runId, CONFIG_FILE } from './portablePaths.ts';
import { verifyIntegrity } from './releaseDigest.ts';

export interface PortableEnvironment {
  app?: Pick<Electron.App, 'isPackaged' | 'getPath'>;
  platform?: NodeJS.Platform;
  environment?: NodeJS.ProcessEnv;
  processId?: number;
  launcherPid?: number;
}

interface AcknowledgementConfig {
  token: string;
  userDataPath: string;
  targetPath: string;
  ackPath: string;
  sha256: string;
  size: number;
}

function isAcknowledgementConfig(value: unknown): value is AcknowledgementConfig {
  if (!value || typeof value !== 'object') return false;
  return 'token' in value && typeof value.token === 'string'
    && 'userDataPath' in value && typeof value.userDataPath === 'string'
    && 'targetPath' in value && typeof value.targetPath === 'string'
    && 'ackPath' in value && typeof value.ackPath === 'string'
    && 'sha256' in value && typeof value.sha256 === 'string'
    && 'size' in value && typeof value.size === 'number' && Number.isSafeInteger(value.size);
}

/** Called only after the packaged main window has successfully loaded its UI. */
export async function acknowledgePortableUpdate({ app, environment = process.env, platform = process.platform,
  processId = process.pid, launcherPid = process.ppid }: PortableEnvironment = {}) {
  const configPath = environment.MATRIX_UPDATE_ACK_CONFIG;
  const token = environment.MATRIX_UPDATE_ACK_TOKEN;
  delete environment.MATRIX_UPDATE_ACK_CONFIG;
  delete environment.MATRIX_UPDATE_ACK_TOKEN;
  if (platform !== 'win32' || !app?.isPackaged || !configPath || !token) return false;
  const userData = await fs.realpath(app.getPath('userData'));
  const resolvedConfig = await fs.realpath(configPath);
  const runDirectory = path.dirname(resolvedConfig);
  if (path.basename(resolvedConfig) !== CONFIG_FILE
    || !runId(path.basename(runDirectory))
    || path.dirname(runDirectory).toLowerCase() !== path.join(userData, 'updates').toLowerCase()) {
    throw new Error('Invalid portable update acknowledgement profile.');
  }
  const config: unknown = JSON.parse(await fs.readFile(resolvedConfig, 'utf8'));
  const { ackPath } = runMarkers(runDirectory);
  const targetPath = await fs.realpath(environment.PORTABLE_EXECUTABLE_FILE || '');
  if (!isAcknowledgementConfig(config) || config.token !== token || config.ackPath !== ackPath
    || config.userDataPath.toLowerCase() !== userData.toLowerCase()
    || config.targetPath.toLowerCase() !== targetPath.toLowerCase()) {
    throw new Error('Invalid portable update acknowledgement token or target.');
  }
  await verifyIntegrity(targetPath, config);
  const temporary = `${ackPath}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(temporary, JSON.stringify({ token, processId, launcherPid }), { flag: 'wx' });
    await fs.rename(temporary, ackPath);
  } finally {
    await fs.unlink(temporary).catch(() => {});
  }
  return true;
}
