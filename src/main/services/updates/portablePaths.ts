import path from 'node:path';

export const CONFIG_FILE = 'install.json';

export function runId(directoryName: string) {
  return /^install-([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.exec(directoryName)?.[1];
}

export function backupPathFor(target: string, id: string) {
  return path.join(path.dirname(target), `.matrix-backup-${id}.exe`);
}

export function runMarkers(directory: string) {
  return {
    readyPath: path.join(directory, 'ready'),
    ackPath: path.join(directory, 'started.json'),
    cancelPath: path.join(directory, 'cancel'),
    errorPath: path.join(directory, 'error.txt'),
    logPath: path.join(directory, 'install.log'),
    successPath: path.join(directory, 'complete'),
  };
}
