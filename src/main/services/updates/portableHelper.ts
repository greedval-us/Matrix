import type { SpawnOptions } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { CONFIG_FILE } from './portablePaths.ts';
import type { InstallPlan } from './portableInstallPlan.ts';

interface InstallerProcess {
  on(event: 'error', listener: (error: Error) => void): void;
  on(event: 'exit', listener: (code: number | null) => void): void;
  kill(): boolean;
  unref(): void;
}

export interface HelperOptions {
  spawn: (command: string, args: string[], options: SpawnOptions) => InstallerProcess;
  handshakeTimeoutMs: number;
  environment: NodeJS.ProcessEnv;
}

async function readOptional(filePath: string) {
  try { return await fs.readFile(filePath, 'utf8'); }
  catch (error) { if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null; throw error; }
}

async function writeHelperFiles({ runDirectory, config }: InstallPlan) {
  const helperPath = path.join(runDirectory, 'install.ps1');
  const bootstrapPath = path.join(runDirectory, 'launch.ps1');
  const configPath = path.join(runDirectory, CONFIG_FILE);
  // readFile is supported for bundled app.asar resources; copyFile is not universal.
  await fs.writeFile(helperPath, await fs.readFile(new URL('./portable-install.ps1', import.meta.url)), { flag: 'wx' });
  await fs.writeFile(bootstrapPath, await fs.readFile(new URL('./portable-launch.ps1', import.meta.url)), { flag: 'wx' });
  await fs.writeFile(configPath, JSON.stringify(config), { encoding: 'utf8', flag: 'wx' });
  return { helperPath, bootstrapPath, configPath };
}

async function waitForReady(child: InstallerProcess, config: InstallPlan['config'], timeoutMs: number) {
  let processError: Error | undefined;
  child.on('error', (error) => { processError = error; });
  child.on('exit', (code) => {
    if (code !== 0) processError ||= new Error(`Portable installer launch failed (code ${code}).`);
  });
  const deadline = Date.now() + timeoutMs;
  while (true) {
    if (processError) throw processError;
    const helperError = await readOptional(config.errorPath);
    if (helperError) throw new Error(`Portable installer: ${helperError}`);
    if (await readOptional(config.readyPath) === config.token) break;
    if (Date.now() >= deadline) throw new Error('Portable installer readiness timed out.');
    await delay(50);
  }
  if (processError) throw processError;
}

export async function launchHelper(plan: InstallPlan, options: HelperOptions) {
  const { config, runDirectory } = plan;
  let child: InstallerProcess | undefined;
  try {
    const { helperPath, bootstrapPath, configPath } = await writeHelperFiles(plan);
    const systemRoot = options.environment.SystemRoot || options.environment.SYSTEMROOT || 'C:\\Windows';
    if (!path.win32.isAbsolute(systemRoot)) throw new Error('Windows system directory must be absolute.');
    const powershell = path.win32.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    child = options.spawn(powershell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-File', bootstrapPath, '-HelperPath', helperPath, '-ConfigPath', configPath], {
      // The bootstrap gives the worker its own hidden console. DETACHED_PROCESS makes
      // Windows PowerShell exit before -File on some hosts, while inheriting the caller's
      // console can terminate the worker when Electron exits.
      cwd: runDirectory, env: { ...options.environment }, detached: false, windowsHide: true, shell: false, stdio: 'ignore',
    });
    await waitForReady(child, config, options.handshakeTimeoutMs);
    child.unref();
  } catch (error) {
    await fs.writeFile(config.cancelPath, 'cancel').catch(() => {});
    await fs.appendFile(config.logPath, `${new Date().toISOString()} Preparation failed: ${error instanceof Error ? error.message : String(error)}\n`).catch(() => {});
    try { child?.kill(); } catch { /* The process may already have exited. */ }
    throw error;
  }
}
