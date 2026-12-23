export const MINIMUM_SPLASH_TIME_MS = 2000;

// WebContents survives both a renderer crash and a full document reload.
// did-navigate excludes same-document navigation (including Vue hash routes).
const documentEndEvents = ['destroyed', 'render-process-gone', 'did-navigate'];

export function onRendererDocumentEnd(owner: NodeJS.EventEmitter, cleanup: () => void) {
  for (const event of documentEndEvents) owner.once?.(event, cleanup);
  return () => {
    for (const event of documentEndEvents) owner.removeListener?.(event, cleanup);
  };
}

type SplashWindow = Pick<Electron.BrowserWindow, 'isDestroyed' | 'destroy'>;
type MainWindow = Pick<Electron.BrowserWindow, 'isDestroyed' | 'show'> & NodeJS.EventEmitter;
interface SplashOptions {
  now?(): number;
  setTimer?(fn: () => void, delay: number): NodeJS.Timeout | number;
  clearTimer?(id: NodeJS.Timeout | number): void;
  minimumTimeMs?: number;
}

export function showWindowAfterSplash(main: MainWindow, splash: SplashWindow, {
  now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout,
  minimumTimeMs = MINIMUM_SPLASH_TIME_MS,
}: SplashOptions = {}) {
  const started = now();
  let timer: NodeJS.Timeout | number | undefined;
  const closeSplash = () => { if (!splash.isDestroyed()) splash.destroy(); };
  const onClosed = () => {
    if (timer !== undefined) clearTimer(timer);
    closeSplash();
  };
  main.once("closed", onClosed);
  main.once("ready-to-show", () => {
    if (main.isDestroyed()) return;
    timer = setTimer(() => {
      timer = undefined;
      closeSplash();
      if (!main.isDestroyed()) main.show();
    }, Math.max(0, minimumTimeMs - (now() - started)));
  });
}
