import { mkdirSync } from 'node:fs';
import path from 'node:path';

interface ProfilePaths {
  commandLine: Pick<Electron.CommandLine, 'getSwitchValue'>;
  getPath(name: 'appData'): string;
  setPath(name: 'userData' | 'sessionData', value: string): void;
}

// The profile name predates the display name and contains existing settings and device keys.
export function configureProfilePaths(app: ProfilePaths) {
  if (app.commandLine.getSwitchValue('user-data-dir')) return;
  const profile = path.join(app.getPath('appData'), 'matrix');
  mkdirSync(profile, { recursive: true });
  app.setPath('userData', profile);
  app.setPath('sessionData', profile);
}
