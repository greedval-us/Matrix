import { rm } from 'node:fs/promises';
import path from 'node:path';
import { saveReleaseCopy, stageRelease, verifyReleaseFile } from './releaseFiles.ts';
import type { Release, ReleaseRepository } from './releasePolicy.ts';

/** Keeps the downloaded file paired with the exact release that was verified. */
export class StagedRelease {
  private readonly filePath: string;
  private readonly release: Release;

  private constructor(filePath: string, release: Release) {
    this.filePath = filePath;
    this.release = release;
  }

  static async download(directory: string, repository: Pick<ReleaseRepository, 'download'>,
    release: Release, signal: AbortSignal, onProgress: (progress: number) => void) {
    const file = await stageRelease(directory, repository, release, signal, onProgress);
    return new StagedRelease(file, release);
  }

  matches(candidate: Release) {
    return candidate.version === this.release.version && candidate.sha256 === this.release.sha256 &&
      candidate.size === this.release.size;
  }

  async verify() {
    await verifyReleaseFile(this.filePath, this.release);
    return { filePath: this.filePath, size: this.release.size, sha256: this.release.sha256 };
  }

  async copyTo(destination: string, currentExecutable: string) {
    if (currentExecutable && path.resolve(destination).toLowerCase() === path.resolve(currentExecutable).toLowerCase()) {
      throw new Error('Для замены запущенного приложения используйте кнопку обновления с перезапуском.');
    }
    await saveReleaseCopy(this.filePath, destination, this.release);
  }

  async discard() {
    await rm(this.filePath, { force: true }).catch(() => {});
  }
}
