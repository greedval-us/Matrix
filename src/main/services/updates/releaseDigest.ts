import { lstat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';

export function isSha256(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}

export async function digest(filePath: string) {
  const hash = createHash('sha256');
  for await (const bytes of createReadStream(filePath)) hash.update(bytes);
  return hash.digest('hex');
}

interface FileIntegrity { sha256: string; size: number }
const defaultErrors = {
  file: 'Update must be a regular file.',
  size: 'Update file size does not match the release.',
  hash: 'Update SHA-256 hash does not match the release.',
};

export async function verifyIntegrity(filePath: string, { sha256, size }: FileIntegrity, errors = defaultErrors) {
  const stat = await lstat(filePath);
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error(errors.file);
  if (stat.size !== size) throw new Error(errors.size);
  if (await digest(filePath) !== sha256) throw new Error(errors.hash);
}
