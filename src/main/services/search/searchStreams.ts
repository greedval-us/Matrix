import type { SearchItem as Item, SearchMeta as Meta } from '../../../shared/ipc/search';
import { grpcError } from './searchErrors.ts';

export interface EventStream<T> {
  on(event: 'data', listener: (data: T) => void): void;
  on(event: 'end', listener: () => void): void;
  on(event: 'error', listener: (error: Error) => void): void;
}
export interface Call extends EventStream<Item>, AsyncIterable<Item> {
  readonly readableEnded?: boolean;
  cancel(): void;
}
export type Delivery = {
  isCancelled: () => boolean,
  cancelledCode: number,
  onChunk?: (items: Item[]) => void | Promise<void>
};

const CHUNK_SIZE = 100;

class SearchBatch {
  items: Item[] = [];
  meta: Meta = {};

  append(message: Item) {
    if (message.meta) this.meta = message.meta;
    else this.items.push(message);
    return this.items.length >= CHUNK_SIZE;
  }

  take() {
    const items = this.items;
    this.items = [];
    return items;
  }

  result(cancelled: boolean) {
    return cancelled ? { ...this.meta, cancelled: true } : this.meta;
  }
}

function cancelledByClient(error: unknown, delivery: Delivery) {
  return delivery.isCancelled() && error !== null && typeof error === 'object'
    && 'code' in error && error.code === delivery.cancelledCode;
}

/** Renderer delivery is synchronous. Flush the last partial batch even on transport failure. */
export function streamToRenderer(call: Call, delivery: Delivery): Promise<Meta> {
  const batch = new SearchBatch();
  return new Promise((resolve, reject) => {
    let settled = false;
    const flush = () => {
      if (batch.items.length) delivery.onChunk?.(batch.take());
    };
    function finish(error?: unknown) {
      if (settled) return;
      settled = true;
      try { flush(); } catch (callbackError) { error ??= callbackError; }
      if (!error) return resolve(batch.result(delivery.isCancelled()));
      reject(error);
      // Cancellation itself can synchronously emit an error.
      try { call.cancel(); } catch {}
    }
    call.on('data', message => {
      if (settled) return;
      try { if (batch.append(message)) flush(); }
      catch (error) { finish(error); }
    });
    call.on('end', () => finish());
    call.on('error', error => {
      if (!settled) finish(cancelledByClient(error, delivery) ? undefined : grpcError(error));
    });
  });
}

/** Translate only errors from gRPC. A disk write can have its own error code. */
async function* readFrames(call: Call, delivery: Delivery) {
  try {
    yield* call;
  } catch (error) {
    if (!cancelledByClient(error, delivery)) throw grpcError(error);
  }
}

export async function streamToDisk(call: Call, delivery: Delivery) {
  const batch = new SearchBatch();
  let failed = false;
  try {
    if (!delivery.onChunk) throw new Error('Не задан обработчик записи результатов поиска');
    for await (const message of readFrames(call, delivery)) {
      if (batch.append(message)) await delivery.onChunk(batch.take());
    }
    if (batch.items.length) await delivery.onChunk(batch.take());
    return batch.result(delivery.isCancelled());
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    if (!call.readableEnded) {
      try { call.cancel(); } catch (error) { if (!failed) throw error; }
    }
  }
}
