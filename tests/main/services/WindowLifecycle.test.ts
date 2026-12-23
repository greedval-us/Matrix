import { required } from './RendererFixtures.ts';
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { showWindowAfterSplash } from "../../../src/main/windowLifecycle.ts";

class TestWindow extends EventEmitter {
  destroyed = false;
  shown = 0;
  isDestroyed() { return this.destroyed; }
  show() { this.shown += 1; }
  destroy() { this.destroyed = true; this.emit("closed"); }
}

function show(main: TestWindow, splash: TestWindow, options: {
  now(): number; setTimer(fn: () => void): number; clearTimer(id: number): void;
}) {
  showWindowAfterSplash(main, splash, options);
}

test("closing the main window before splash delay cancels its pending show", () => {
  const main = new TestWindow();
  const splash = new TestWindow();
  let callback: (() => void) | undefined;
  let cleared;
  show(main, splash, { now: () => 0, setTimer: (fn) => { callback = fn; return 42; }, clearTimer: (id) => { cleared = id; } });
  main.emit("ready-to-show");
  main.destroy();
  required(callback)();
  assert.equal(cleared, 42);
  assert.equal(main.shown, 0);
  assert.equal(splash.destroyed, true);
});

test("each window delay captures its own main window and splash", () => {
  const first = new TestWindow();
  const firstSplash = new TestWindow();
  const second = new TestWindow();
  const secondSplash = new TestWindow();
  const callbacks: Array<() => void> = [];
  const options = { now: () => 0, setTimer: (fn: () => void) => callbacks.push(fn), clearTimer() {} };
  show(first, firstSplash, options);
  show(second, secondSplash, options);
  first.emit("ready-to-show");
  second.emit("ready-to-show");
  required(callbacks[0])();
  assert.equal(first.shown, 1);
  assert.equal(second.shown, 0);
  assert.equal(firstSplash.destroyed, true);
  assert.equal(secondSplash.destroyed, false);
});
