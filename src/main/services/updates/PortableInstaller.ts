import { spawn as spawnProcess } from 'node:child_process';
import path from 'node:path';
import type { PortableEnvironment } from './portableAcknowledgement.ts';
import { createInstallPlan, handoffCandidate, type InstallFile } from './portableInstallPlan.ts';
import { launchHelper, type HelperOptions } from './portableHelper.ts';

export { acknowledgePortableUpdate, type PortableEnvironment } from './portableAcknowledgement.ts';

interface InstallerOptions extends PortableEnvironment, Partial<Pick<HelperOptions, 'spawn' | 'handshakeTimeoutMs'>> {
  executablePath?: string;
  exitTimeoutMs?: number;
  startupTimeoutMs?: number;
  startupStabilityMs?: number;
}

export class PortableInstaller {
  private readonly options: Required<Omit<InstallerOptions, 'app'>> & Pick<InstallerOptions, 'app'>;
  private state: 'idle' | 'preparing' | 'prepared' = 'idle';

  constructor({ app, environment = process.env, platform = process.platform, spawn = spawnProcess,
    processId = process.pid, launcherPid = process.ppid, executablePath = process.execPath,
    handshakeTimeoutMs = 15000, exitTimeoutMs = 120000, startupTimeoutMs = 60000, startupStabilityMs = 2000 }: InstallerOptions = {}) {
    this.options = { ...(app && { app }), environment, platform, spawn, processId, launcherPid, executablePath,
      handshakeTimeoutMs, exitTimeoutMs, startupTimeoutMs, startupStabilityMs };
  }

  get canInstall() {
    const target = this.options.environment.PORTABLE_EXECUTABLE_FILE;
    return this.options.platform === 'win32' && this.options.app?.isPackaged === true && typeof target === 'string'
      && /^(?:[a-z]:[\\/]|\\\\[^?\\]+\\[^\\]+\\)/i.test(target)
      && !/[\0\r\n]/.test(target) && path.win32.extname(target).toLowerCase() === '.exe';
  }

  // The caller quits Electron only after this handshake succeeds. Never use process.execPath
  // as the replacement target: NSIS portable runs Electron from a temporary extraction.
  async prepare(file: InstallFile) {
    const launcher = this.options.environment.PORTABLE_EXECUTABLE_FILE;
    if (!this.canInstall || !launcher || !this.options.app) throw new Error('Automatic installation requires a packaged Windows portable app.');
    if (this.state !== 'idle') throw new Error('Portable installation is already prepared.');
    this.state = 'preparing';
    try {
      const plan = await createInstallPlan(file, launcher, this.options.app.getPath('userData'), this.options);
      await handoffCandidate(plan, () => launchHelper(plan, this.options));
      this.state = 'prepared';
      return true;
    } catch (error) {
      this.state = 'idle';
      throw error;
    }
  }
}
