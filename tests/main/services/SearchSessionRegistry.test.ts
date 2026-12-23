import { required } from './RendererFixtures.ts';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { SearchSessionRegistry, withTemporaryClient } from '../../../src/main/services/SearchSessionRegistry.ts';
import type { SearchClient } from '../../../src/main/services/SearchSessionRegistry';
import { indexStatus } from './RendererFixtures.ts';

const ownerFixture = (id: number) => Object.assign(new EventEmitter(), { id, isDestroyed: (): boolean => false });

function pendingClient() {
  const { promise, resolve } = Promise.withResolvers<{ status: string }>();
  return {
    connect: async () => indexStatus(await promise),
    async listDatabases() { return []; },
    async search() { throw new Error('Unexpected search'); },
    cancel() {},
    disposeCount: 0,
    async dispose() { this.disposeCount += 1; },
    resolve,
  } satisfies SearchClient & { disposeCount: number; resolve: typeof resolve };
}

test('destroying a connecting tab cannot resurrect its client', async () => {
  const client = pendingClient();
  const sessions = new SearchSessionRegistry({ createClient: () => client });
  const owner = ownerFixture(1);
  const creating = sessions.create('tab', owner);
  const rejected = assert.rejects(creating, /закрыт/);
  await sessions.destroy('tab', owner);
  client.resolve({ status: 'running' });
  await rejected;
  assert.equal(sessions.get('tab', owner), undefined);
  assert.equal(client.disposeCount, 1);
});

test('reset invalidates pending connections and isolates tab ownership by renderer', async () => {
  const clients = [pendingClient(), pendingClient()];
  let next = 0;
  const sessions = new SearchSessionRegistry({ createClient: () => required(clients[next++]) });
  const first = sessions.create('same-tab', ownerFixture(1));
  const second = sessions.create('same-tab', ownerFixture(2));
  const rejected = [assert.rejects(first, /закрыт/), assert.rejects(second, /закрыт/)];
  await sessions.reset();
  clients.forEach((client) => client.resolve({ status: 'running' }));
  await Promise.all(rejected);
  assert.deepEqual(clients.map((client) => client.disposeCount), [1, 1]);
});

test('renderer destruction disposes its connected clients', async () => {
  const owner = ownerFixture(1);
  const client = pendingClient();
  client.resolve({ status: 'running' });
  const sessions = new SearchSessionRegistry({ createClient: () => client });
  await sessions.create('tab', owner);
  owner.emit('destroyed');
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(sessions.get('tab', owner), undefined);
  assert.equal(client.disposeCount, 1);
});

test('temporary client cleanup cannot replace an operation failure', async () => {
  const original = new Error('connection rejected');
  let disposed = false;
  await assert.rejects(withTemporaryClient(
    () => ({ ...pendingClient(), async dispose() { disposed = true; throw new Error('cleanup failed'); } }),
    async () => { throw original; },
  ), (error) => error === original);
  assert.equal(disposed, true);
});

test('replacing a pending client closes it and keeps only the replacement', async () => {
  const clients = [pendingClient(), pendingClient()];
  let next = 0;
  const owner = ownerFixture(1);
  const sessions = new SearchSessionRegistry({ createClient: () => required(clients[next++]) });
  const first = sessions.create('tab', owner);
  const rejected = assert.rejects(first, /закрыт/);
  const second = sessions.create('tab', owner);
  required(clients[1]).resolve({ status: 'running' });
  await second;
  required(clients[0]).resolve({ status: 'running' });
  await rejected;
  assert.equal(sessions.get('tab', owner), clients[1]);
  assert.equal(required(clients[0]).disposeCount, 1);
  await sessions.reset();
});

test('failed constructors and already destroyed renderers leave no owner listeners', async () => {
  const owner = ownerFixture(1);
  owner.isDestroyed = () => false;
  const sessions = new SearchSessionRegistry({ createClient() { throw new Error('constructor failure'); } });
  await assert.rejects(sessions.create('tab', owner), /constructor failure/);
  assert.equal(owner.listenerCount('destroyed'), 0);
  assert.equal(sessions['owners'].size, 0);
  owner.isDestroyed = () => true;
  await assert.rejects(sessions.create('tab', owner), /закрыт/);
  assert.equal(owner.listenerCount('destroyed'), 0);
});

test('configuration reset also disposes a temporary operation still connecting', async () => {
  const client = pendingClient();
  const owner = ownerFixture(1);
  const sessions = new SearchSessionRegistry({ createClient: () => client });
  const pending = sessions.withTemporary(owner, (service) => service.connect());
  const rejected = assert.rejects(pending, /закрыт/);
  await sessions.reset();
  client.resolve({ status: 'running' });
  await rejected;
  assert.equal(client.disposeCount, 1);
});

test('failed replacement constructor keeps the existing session owned and usable', async () => {
  const client = pendingClient();
  client.resolve({ status: 'running' });
  let attempts = 0;
  const sessions = new SearchSessionRegistry({ createClient() { if (attempts++) throw new Error('constructor failure'); return client; } });
  const owner = ownerFixture(1);
  await sessions.create('tab', owner);
  await assert.rejects(sessions.create('tab', owner), /constructor failure/);
  assert.equal(sessions.get('tab', owner), client);
  assert.equal(client.disposeCount, 0);
  await sessions.reset();
});
