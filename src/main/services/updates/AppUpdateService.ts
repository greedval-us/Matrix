import { EventEmitter } from 'node:events';
import { StagedRelease } from './StagedRelease.ts';
import { grpcCode } from '../../utils/grpcConnection.ts';
import { compareVersions, updateError, validateRelease, type Release, type ReleaseTarget, type ReleaseRepository } from './releasePolicy.ts';
import type { PortableInstaller } from './PortableInstaller.ts';
import type { UpdateState } from '../../../shared/ipc/desktop';
import type { UpdateOperations } from '../../ipc/handlers';

export { verifyReleaseFile } from './releaseFiles.ts';

type Installer = Pick<PortableInstaller, 'canInstall' | 'prepare'>;

interface Options {
  repository: ReleaseRepository;
  currentVersion: string;
  target: ReleaseTarget | null;
  directory: string;
  installer?: Installer;
  currentExecutable?: string;
}

/** Main owns all paths and trusted metadata; the renderer can only request fixed actions. */
export class AppUpdateService extends EventEmitter<{ state: [UpdateState] }> implements UpdateOperations {
  private readonly repository: ReleaseRepository;
  private readonly target: ReleaseTarget | null;
  private readonly installer: Installer | undefined;
  private readonly directory: string;
  private readonly currentExecutable: string;
  private readonly state: UpdateState;
  private closed = false;
  private saving = false;
  private staged: StagedRelease | null = null;
  private checking: Promise<UpdateState> | null = null;
  private downloading: Promise<UpdateState> | null = null;
  private installation: Promise<UpdateState> | null = null;
  private controller: AbortController | null = null;
  private startTimer?: NodeJS.Timeout;
  private pollTimer?: NodeJS.Timeout;

  constructor({ repository, currentVersion, target, directory, installer, currentExecutable = '' }: Options) {
    super();
    this.repository = repository;
    this.target = target;
    this.installer = installer;
    this.directory = directory;
    this.currentExecutable = currentExecutable;
    this.state = { status: 'idle', currentVersion, release: null, canInstall: Boolean(installer?.canInstall), progress: 0, error: '', checkedAt: null };
  }

  getState() { return structuredClone(this.state); }
  private setState(values: Partial<UpdateState>) { Object.assign(this.state, values); this.emit('state', this.getState()); return this.getState(); }

  check({ force = false } = {}) {
    if (this.checking) return this.checking;
    if (this.closed || this.saving || ['downloading', 'installing'].includes(this.state.status) || this.state.status === 'ready' && !force) return Promise.resolve(this.getState());
    this.checking = this.performCheck().finally(() => { this.checking = null; });
    return this.checking;
  }

  private async performCheck() {
    const previousStatus = this.state.status;
    this.setState({ status: 'checking', error: '' });
    try {
      const release = this.target ? validateRelease(await this.repository.getLatest(this.target), this.target) : null;
      if (this.closed) return this.getState();
      const newer = release && compareVersions(release.version, this.state.currentVersion) > 0;
      if (newer && this.staged?.matches(release)) {
        return this.setState({ status: 'ready', release, progress: 100, checkedAt: Date.now() });
      }
      await this.clearStaged();
      return this.setState({ status: newer ? 'available' : 'idle', release: newer ? release : null, progress: 0, checkedAt: Date.now() });
    } catch (error) {
      if (this.closed) return this.getState();
      const code = grpcCode(error);
      if (code === 5 || code === 12) {
        await this.clearStaged();
        return this.setState({ status: 'idle', release: null, progress: 0, error: '', checkedAt: Date.now() });
      }
      return this.setState({ status: previousStatus === 'ready' ? 'ready' : 'error', error: updateError(error, 'check'), checkedAt: Date.now() });
    }
  }

  download() {
    if (this.downloading) return this.downloading;
    if (this.closed || this.state.status === 'ready') return Promise.resolve(this.getState());
    if (!this.state.release || ['checking', 'installing'].includes(this.state.status)) return Promise.reject(new Error('Сначала проверьте наличие обновлений.'));
    this.controller = new AbortController();
    this.downloading = this.performDownload(this.state.release, this.controller.signal).finally(() => { this.downloading = null; this.controller = null; });
    return this.downloading;
  }

  private async performDownload(release: Release, signal: AbortSignal) {
    this.setState({ status: 'downloading', progress: 0, error: '' });
    try {
      this.staged = await StagedRelease.download(this.directory, this.repository, release, signal, progress => {
        if (progress !== this.state.progress) this.setState({ progress });
      });
      return this.setState({ status: 'ready', progress: 100 });
    } catch (error) {
      return this.setState({ status: signal.aborted ? 'available' : 'error', progress: 0, error: signal.aborted ? '' : updateError(error) });
    }
  }

  async cancel() {
    this.controller?.abort(new Error('Загрузка отменена.'));
    await this.downloading;
    return this.getState();
  }

  async install() {
    if (this.closed || this.saving || this.state.status !== 'ready' || !this.staged || !this.installer?.canInstall) throw new Error('Обновление с перезапуском доступно для скачанной portable-версии Windows.');
    this.installation = this.prepareInstallation(this.installer);
    try { return await this.installation; }
    finally { this.installation = null; }
  }

  private async prepareInstallation(installer: Installer) {
    this.setState({ status: 'installing', error: '' });
    try {
      await installer.prepare(await this.verifyStaged());
      return this.getState();
    } catch (error) {
      if (this.staged) this.setState({ status: 'ready', error: 'Не удалось подготовить замену приложения. Можно сохранить файл обновления и запустить его вручную.' });
      throw new Error(this.state.error, { cause: error });
    }
  }

  async saveCopy(choosePath: (name: string) => Promise<string | null>) {
    if (this.saving || this.state.status === 'installing' || this.closed) return { saved: false };
    this.saving = true;
    try {
      const state = await this.download();
      if (state.status !== 'ready' || !this.staged || !state.release) throw new Error(state.error || 'Сначала скачайте обновление.');
      const destination = await choosePath(state.release.name);
      if (!destination) return { saved: false };
      await this.verifyStaged();
      await this.staged.copyTo(destination, this.currentExecutable);
      return { saved: true };
    } finally {
      this.saving = false;
    }
  }

  private async clearStaged() {
    await this.staged?.discard();
    this.staged = null;
  }

  private async verifyStaged() {
    try {
      if (!this.staged) throw new Error('Сначала скачайте обновление.');
      return await this.staged.verify();
    } catch (error) {
      await this.clearStaged();
      this.setState({ status: 'error', progress: 0, error: 'Файл обновления повреждён или удалён. Скачайте его заново.' });
      throw error;
    }
  }

  start() {
    this.startTimer = setTimeout(() => { void this.check(); }, 3000);
    this.pollTimer = setInterval(() => { void this.check(); }, 30 * 60 * 1000);
    this.startTimer.unref?.(); this.pollTimer.unref?.();
  }

  async shutdown() {
    this.closed = true;
    clearTimeout(this.startTimer); clearInterval(this.pollTimer);
    this.repository.shutdown();
    await this.cancel();
    await this.checking;
    // Preparation copies onto the EXE's volume before its readiness handshake.
    // Native window close must not remove that source while the copy is pending.
    await this.installation?.catch(() => {});
    await this.clearStaged();
    this.removeAllListeners();
  }
}
