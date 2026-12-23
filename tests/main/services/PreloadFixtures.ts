import { EventEmitter } from 'node:events';
import { mock } from 'node:test';
import type { RendererPort } from '../../../src/shared/ipc/desktop';
import type { RegistrationTarget, RequestWrapper } from '../../../src/main/ipc/registerIpcHandlers';
import { createPreloadApis } from '../../../src/shared/createPreloadApis.ts';

type Listener<T> = (event: unknown, payload: T) => void;
interface PreloadMock<T> {
  invoke(...args: unknown[]): Promise<unknown>;
  send?(): void;
  on?(channel: string, handler: Listener<T>): void;
  removeListener?(channel: string, handler: Listener<T>): void;
}

// The actual renderer receives untrusted replies and events from the main process.
export function preloadFixture<T = unknown>(renderer: PreloadMock<T>) {
  const port: RendererPort = {
    async invoke() { throw new Error('Unexpected IPC invocation'); },
    send() {}, on() {}, removeListener() {},
  };
  mock.method(port, 'invoke', renderer.invoke);
  if (renderer.on) mock.method(port, 'on', renderer.on);
  if (renderer.removeListener) mock.method(port, 'removeListener', renderer.removeListener);
  if (renderer.send) mock.method(port, 'send', renderer.send);
  return createPreloadApis(port);
}

export function ipcFixture() {
  const requests = new Map<string, (...args: unknown[]) => unknown>();
  const ipc: RegistrationTarget = Object.assign(new EventEmitter(), {
    handle(channel: string, callback: Parameters<RegistrationTarget['handle']>[1]) {
      // Exercise IPC validation with the exact arguments sent by the simulated renderer.
      requests.set(channel, (...args) => Reflect.apply(callback, undefined, args));
    },
    removeHandler(channel: string) { requests.delete(channel); },
  });
  const wrap: RequestWrapper = (_channel, handler) => handler;
  return { ipc, requests, wrap };
}
