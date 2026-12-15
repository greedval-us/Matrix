// @ts-check
import { grpcError } from './searchErrors.js';

/** @typedef {import('../../../shared/ipc/search').SearchItem} Item */
/** @typedef {import('../../../shared/ipc/search').SearchMeta} Meta */
/** @typedef {import('@grpc/grpc-js').ClientReadableStream<Item>} Call */
/**
 * @typedef {{
 *   isCancelled: () => boolean,
 *   cancelledCode: number,
 *   onChunk?: (items: Item[]) => void | Promise<void>
 * }} Delivery
 */

const CHUNK_SIZE = 100;

class SearchBatch {
  /** @type {Item[]} */
  items = [];
  /** @type {Meta} */
  meta = {};

  /** @param {Item} message */
  append(message) {
    if (message.meta) this.meta = message.meta;
    else this.items.push(message);
    return this.items.length >= CHUNK_SIZE;
  }

  take() {
    const items = this.items;
    this.items = [];
    return items;
  }

  /** @param {boolean} cancelled */
  result(cancelled) {
    return cancelled ? { ...this.meta, cancelled: true } : this.meta;
  }
}

/** @param {unknown} error @param {Delivery} delivery */
function cancelledByClient(error, delivery) {
  return delivery.isCancelled() && error !== null && typeof error === 'object'
    && 'code' in error && error.code === delivery.cancelledCode;
}

/**
 * Renderer delivery is synchronous. Flush the last partial batch even on transport failure.
 * @param {Call} call
 * @param {Delivery} delivery
 * @returns {Promise<Meta>}
 */
export function streamToRenderer(call, delivery) {
  const batch = new SearchBatch();
  return new Promise((resolve, reject) => {
    let settled = false;
    const flush = () => {
      if (batch.items.length) delivery.onChunk?.(batch.take());
    };
    /** @param {unknown} [error] */
    function finish(error) {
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

/** Translate only errors from gRPC. A disk write can have its own error code.
 * @param {Call} call
 * @param {Delivery} delivery
 */
async function* readFrames(call, delivery) {
  try {
    yield* call;
  } catch (error) {
    if (!cancelledByClient(error, delivery)) throw grpcError(error);
  }
}

/** @param {Call} call @param {Delivery} delivery */
export async function streamToDisk(call, delivery) {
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
