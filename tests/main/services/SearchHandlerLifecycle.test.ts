import { ipcFixture } from './PreloadFixtures.ts';
import { required } from './RendererFixtures.ts';
import { indexStatus, searchService, config as publicConfig } from './RendererFixtures.ts';
import type { ConnectionDraft, SearchProgress } from '../../../src/shared/ipc/search';
import type { SearchClient } from '../../../src/main/services/SearchSessionRegistry';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { access } from 'node:fs/promises';
import test from 'node:test';
import { SearchHandler } from '../../../src/main/ipc/SearchHandler.ts';
import { SearchResultSpool } from '../../../src/main/services/SearchResultSpool.ts';
import { IPC_CHANNELS } from '../../../src/shared/constants/ipcChannels.ts';
import log from '../../../src/main/utils/logger.ts';

type Options = NonNullable<ConstructorParameters<typeof SearchHandler>[1]>;
type FixtureClient = SearchClient & { disposals: number };
function tokenFrom(events: SearchProgress[]) {
  const event = events.at(-1);
  assert.ok(event && 'largeResults' in event && event.largeResults);
  return event.largeResults.token;
}

function fixture(t: test.TestContext, options: Options = {}) {
  const events: SearchProgress[] = [];
  const owner = Object.assign(new EventEmitter(), {
    id: 1, isDestroyed: () => false, send: (_channel: string, payload: SearchProgress) => { events.push(payload); },
  });
  const client: FixtureClient = {
    disposals: 0,
    async connect() { return indexStatus(); },
    async listDatabases() { return []; },
    cancel() {},
    async search(_query, { onChunk } = {}) {
      assert.ok(onChunk);
      await onChunk([{ field_labels: {}, object_data: { source_name: 'test', fields: { city: 'sample' } } }]);
      return { total_hits: '1', returned_hits: '1' };
    },
    async dispose() { this.disposals++; },
  };
  const handler = new SearchHandler({ get() {}, set() {} }, { createClient: () => client, ...options });
  t.after(() => handler.shutdown());
  return { owner, client, handler, events };
}

test('a saved configuration reaches the renderer despite a transport close failure; a rejected save keeps sessions', async t => {
  const { ipc, wrap, requests } = ipcFixture();
  const connectionService = {
    getResolvedConfig() { throw new Error('Unexpected connection'); },
    getPublicConfig() { throw new Error('Unexpected configuration read'); },
    async updateConfig(draft: ConnectionDraft) {
      if (!draft.endpoint) throw new Error('invalid endpoint');
      return publicConfig({ endpoint: draft.endpoint });
    },
  };
  const { handler, owner, client } = fixture(t, {
    ipc, wrap, connectionService,
  });
  handler.register();
  const save = async (...args: unknown[]) => required(requests.get(IPC_CHANNELS.search.setConfig))(...args);
  const warning = t.mock.method(log, 'warn', () => {});
  const dispose = t.mock.method(client, 'dispose', () => { throw new Error('private transport details'); });
  await handler.sessions.create(7, owner);

  await assert.rejects(save({ sender: owner }, {}), /invalid endpoint/);
  assert.equal(handler.sessions.get(7, owner), client);
  assert.equal(dispose.mock.callCount(), 0);

  const config = await save({ sender: owner }, { endpoint: 'new-server' });
  assert.deepEqual(config, publicConfig({ endpoint: 'new-server' }));
  assert.equal(handler.sessions.get(7, owner), undefined);
  assert.equal(dispose.mock.callCount(), 1);
  assert.equal(warning.mock.callCount(), 1);
  assert.doesNotMatch(required(warning.mock.calls[0]).arguments.join(' '), /private transport details/);
});

for (const event of ['did-navigate', 'render-process-gone', 'destroyed']) {
  test(`search releases its session, worker and temporary results on ${event}`, async t => {
    const { owner, client, handler, events } = fixture(t);
    await handler.sessions.create(7, owner);
    await handler.run(owner, 7, { number: '1234%' }, true);
    const token = tokenFrom(events);
    const spool = await handler.diskResults.get(owner, 7, token);

    owner.emit('did-navigate-in-page');
    assert.equal(handler.sessions.get(7, owner), client);
    assert.equal((await spool.summary()).recordCount, 1);

    owner.emit(event);
    await Promise.all(handler.diskResults.cleanups);
    assert.equal(client.disposals, 1);
    assert.equal(handler.sessions.get(7, owner), undefined);
    await assert.rejects(handler.diskResults.get(owner, 7, token), /недоступны/);
    await assert.rejects(access(spool.directory), { code: 'ENOENT' });
    assert.equal(spool.worker.threadId, -1);
    assert.equal(owner.eventNames().length, 0);
  });
}

test('failure delivering the initial result token releases the unpublished spool', async t => {
  const { owner, handler } = fixture(t);
  await handler.sessions.create(7, owner);
  owner.send = () => { throw new Error('cannot send progress'); };
  await assert.rejects(handler.run(owner, 7, { number: '1234%' }, true), /cannot send progress/);
  assert.equal(handler.diskResults.owners.has(owner), false);
});

test('a stream finishing after reload sends no events to the new document', async t => {
  const { owner, handler, client, events } = fixture(t);
  const end = Promise.withResolvers<void>();
  client.search = async (_query, { onChunk } = {}) => {
    assert.ok(onChunk);
    await end.promise;
    onChunk([{ field_labels: {}, object_data: { source_name: '', fields: {} } }]);
    return { cancelled: true };
  };
  await handler.sessions.create(7, owner);
  const run = handler.run(owner, 7, { number: '1234' });
  owner.emit('did-navigate');
  end.resolve();
  assert.deepEqual(await run, { cancelled: true });
  assert.deepEqual(events.map(event => event.type), ['started']);
});

for (const large of [false, true]) {
  test(`reset during ${large ? 'disk-backed' : 'ordinary'} search settles the progress subscription`, { timeout: 5000 }, async t => {
    const { owner, handler, client, events } = fixture(t);
    owner.send = (_channel, event) => { events.push(event); owner.emit('progress', event); };
    type Api = import('../../../src/shared/ipc/desktop').DesktopApi['searchAPI'];
    const api: Pick<Api, 'createClient' | 'run' | 'onProgress'> = {
      createClient: tab => handler.sessions.create(tab, owner),
      run: (...args) => handler.run(owner, ...args),
      onProgress(callback) {
        owner.on('progress', callback);
        return () => owner.off('progress', callback);
      },
    };
    const renderer = searchService(api);
    const started = Promise.withResolvers<void>();
    const end = Promise.withResolvers<{cancelled: boolean}>();
    client.search = async (_query, { onChunk } = {}) => {
      assert.ok(onChunk);
      await onChunk([{ field_labels: {}, object_data: { source_name: 'test', fields: { city: 'sample' } } }]);
      started.resolve();
      return end.promise;
    };
    await renderer.createClient(7);
    const run = renderer.search(7, { number: '1234%' }, { largeResults: large });
    await started.promise;
    await handler.sessions.reset();
    end.resolve({ cancelled: true });
    assert.deepEqual(await run, { meta: { cancelled: true } });
    assert.equal(owner.listenerCount('progress'), 0);
    if (large) {
      const spool = await handler.diskResults.get(owner, 7, tokenFrom(events));
      assert.equal((await spool.summary()).recordCount, 1);
    }
  });
}

test('a disk-backed stream finishing after renderer loss cannot publish or retain results', async t => {
  const { owner, handler, client, events } = fixture(t);
  const started = Promise.withResolvers<void>();
  const end = Promise.withResolvers<{cancelled: boolean}>();
  client.search = async () => { started.resolve(); return end.promise; };
  await handler.sessions.create(7, owner);
  const run = handler.run(owner, 7, { number: '1234%' }, true);
  await started.promise;
  const spool = await handler.diskResults.get(owner, 7, tokenFrom(events));
  owner.emit('render-process-gone');
  await Promise.all(handler.diskResults.cleanups);
  end.resolve({ cancelled: true });
  await assert.rejects(run, /закрыто/);
  assert.deepEqual(events.map(event => event.type), ['started']);
  await assert.rejects(access(spool.directory), { code: 'ENOENT' });
});

test('reset while the spool is opening cannot restart a disposed transport', async t => {
  const { owner, handler, client, events } = fixture(t);
  await handler.sessions.create(7, owner);
  let searches = 0;
  client.search = async () => { searches++; return { cancelled: true }; };
  const run = handler.run(owner, 7, { number: '1234%' }, true);
  await handler.sessions.reset();
  assert.deepEqual(await run, { cancelled: true });
  assert.equal(searches, 0);
  assert.deepEqual(events, []);
  assert.equal(handler.diskResults.owners.has(owner), false);
});

test('late failure opening a cleared spool preserves the replacement on the same tab', async t => {
  const { owner, handler, events } = fixture(t);
  await handler.sessions.create(7, owner);
  const opening = Promise.withResolvers();
  const create = t.mock.method(SearchResultSpool, 'create', () => opening.promise);
  const first = handler.run(owner, 7, { number: '1234%' }, true);
  const failed = assert.rejects(first, /open failed/);
  const cleared = assert.rejects(handler.diskResults.clear(owner, 7), /open failed/);
  create.mock.restore();
  await handler.run(owner, 7, { number: '1234%' }, true);
  opening.reject(new Error('open failed'));
  await Promise.all([failed, cleared]);
  const spool = await handler.diskResults.get(owner, 7, tokenFrom(events));
  assert.equal((await spool.summary()).recordCount, 1);
});
