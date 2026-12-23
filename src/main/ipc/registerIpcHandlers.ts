import type { IpcMain } from 'electron';

export type RequestHandler = Parameters<IpcMain['handle']>[1];
type EventHandler = Parameters<IpcMain['on']>[1];

export type RequestWrapper = (channel: string, handler: RequestHandler) => RequestHandler;

export interface RegistrationTarget {
  handle(channel: string, handler: RequestHandler): void;
  removeHandler(channel: string): void;
  on(channel: string, handler: EventHandler): void;
  removeListener(channel: string, handler: EventHandler): void;
}

export function registerIpcHandlers(
  ipc: RegistrationTarget,
  requests: Record<string, RequestHandler>,
  events: Record<string, EventHandler> = {},
  wrap: RequestWrapper = (_channel, handler) => handler,
) {
  const registeredRequests: string[] = [];
  const registeredEvents: [string, EventHandler][] = [];
  const unregister = () => {
    for (const channel of registeredRequests.splice(0)) ipc.removeHandler(channel);
    for (const [channel, handler] of registeredEvents.splice(0)) ipc.removeListener(channel, handler);
  };
  try {
    for (const [channel, handler] of Object.entries(requests)) {
      ipc.handle(channel, wrap(channel, handler));
      registeredRequests.push(channel);
    }
    for (const [channel, handler] of Object.entries(events)) {
      ipc.on(channel, handler);
      registeredEvents.push([channel, handler]);
    }
  } catch (error) {
    unregister();
    throw error;
  }
  return unregister;
}
