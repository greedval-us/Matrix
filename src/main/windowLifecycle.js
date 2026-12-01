export const MINIMUM_SPLASH_TIME_MS = 2000;

// WebContents survives both a renderer crash and a full document reload.
// did-navigate excludes same-document navigation (including Vue hash routes).
const documentEndEvents = ['destroyed', 'render-process-gone', 'did-navigate'];

export function onRendererDocumentEnd(owner, cleanup) {
  for (const event of documentEndEvents) owner.once?.(event, cleanup);
  return () => {
    for (const event of documentEndEvents) owner.removeListener?.(event, cleanup);
  };
}

export function showWindowAfterSplash(main, splash, {
  now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout,
  minimumTimeMs = MINIMUM_SPLASH_TIME_MS,
} = {}) {
  const started = now();
  let timer;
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
