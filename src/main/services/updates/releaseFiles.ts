import { createHash, randomUUID } from 'node:crypto';
import { chmod, copyFile, mkdir, open, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { verifyIntegrity } from './releaseDigest.ts';
import { RELEASE_CHUNK_BYTES, type Release, type ReleaseRepository } from './releasePolicy.ts';

export async function verifyReleaseFile(filePath: string, release: Release) {
  const changed = 'Размер файла обновления изменился. Скачайте его заново.';
  await verifyIntegrity(filePath, release, {
    file: changed,
    size: changed,
    hash: 'Проверка файла обновления не пройдена. Скачайте его заново.',
  });
}

export async function stageRelease(
  directory: string,
  repository: Pick<ReleaseRepository, 'download'>,
  release: Release,
  signal: AbortSignal,
  onProgress: (progress: number) => void,
) {
  const staged = path.join(directory, `${randomUUID()}${path.extname(release.name)}`);
  const partial = `${staged}.part`;
  let handle;
  try {
    await mkdir(directory, { recursive: true });
    signal.throwIfAborted();
    handle = await open(partial, 'wx', 0o600);
    const hash = createHash('sha256');
    let received = 0;
    for await (const chunk of repository.download(release, { signal })) {
      signal.throwIfAborted();
      if (!Buffer.isBuffer(chunk) || chunk.length === 0 || chunk.length > RELEASE_CHUNK_BYTES) throw new Error('Invalid release chunk');
      received += chunk.length;
      if (received > release.size) throw new Error('Release exceeds expected size');
      hash.update(chunk);
      await handle.writeFile(chunk);
      const progress = Math.floor(received / release.size * 100);
      onProgress(progress);
    }
    signal.throwIfAborted();
    if (received !== release.size || hash.digest('hex') !== release.sha256) throw new Error('Release integrity check failed');
    await handle.sync();
    await handle.close(); handle = null;
    signal.throwIfAborted();
    await rename(partial, staged);
    return staged;
  } catch (error) {
    await handle?.close().catch(() => {});
    await rm(partial, { force: true }).catch(() => {});
    await rm(staged, { force: true }).catch(() => {});
    throw error;
  }
}

export async function saveReleaseCopy(filePath: string, destination: string, release: Release) {
  const temporary = path.join(path.dirname(destination), `.matrix-download-${randomUUID()}.tmp`);
  try {
    await copyFile(filePath, temporary);
    await verifyReleaseFile(temporary, release);
    if (release.kind === 'appimage') await chmod(temporary, 0o700);
    await rename(temporary, destination);
  } finally {
    await rm(temporary, { force: true }).catch(() => {});
  }
}
