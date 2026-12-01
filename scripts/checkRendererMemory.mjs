import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import { once } from 'node:events';

// Run through the Electron fixture harness with npm run test:visual -- --memory.
export async function checkRendererMemory({ debuggerClient, evaluate, navigate, waitFor, setInput,
  searchNumber, sessions, samples, progress }) {
  await evaluate(() => { window.memoryProbes = []; });

  const warmupCycles = 4;
  const measuredCycles = 60;
  let cycleNumber = 0;
  async function track(selector) {
    await evaluate((selector, cycle) => {
      const element = document.querySelector(selector);
      if (!element) throw new Error('Missing memory probe: ' + selector);
      window.memoryProbes.push({ cycle, selector, ref: new WeakRef(element) });
    }, selector, cycleNumber);
  }

  async function press(selector) {
    await waitFor(selector => Boolean(document.querySelector(selector)), selector);
    await evaluate(selector => {
      const button = document.querySelector(selector);
      button.focus();
      button.click();
    }, selector);
  }

  async function measureHeap() {
    await debuggerClient.sendCommand('HeapProfiler.collectGarbage');
    await evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await debuggerClient.sendCommand('HeapProfiler.collectGarbage');
    const { usedSize } = await debuggerClient.sendCommand('Runtime.getHeapUsage');
    return usedSize;
  }

  async function sample(cycles) {
    const usedHeapBytes = await measureHeap();
    const { documents, nodes, jsEventListeners } = await debuggerClient.sendCommand('Memory.getDOMCounters');
    const retained = await evaluate(() => {
      window.memoryProbes = window.memoryProbes.filter(probe => probe.ref.deref());
      return window.memoryProbes.map(({ cycle, selector }) => ({ cycle, selector }));
    });
    const point = { phase: 'closed', cycles, usedHeapBytes, documents, nodes, jsEventListeners, retained, sessions: sessions.size };
    samples.push(point);
    progress(JSON.stringify(point));
    assert.equal(sessions.size, 0, 'Every completed search should release its session');
    assert.deepEqual(retained, [], 'Closed tabs, dialogs and pages should be collectible');
    const baseline = samples.find(point => point.phase === 'closed');
    assert.equal(documents, baseline.documents, 'The same page should have the same document count');
    assert.ok(nodes <= baseline.nodes, 'DOM nodes should not accumulate across cycles');
    assert.ok(jsEventListeners <= baseline.jsEventListeners, 'Listeners should not accumulate across cycles');
  }

  async function cycle() {
    cycleNumber++;
    await navigate('/search');
    await press('.search-new-tab');
    await waitFor(() => document.querySelectorAll('.search-tab').length === 2);
    await evaluate(() => [...document.querySelectorAll('.search-field-option')].find(button => button.textContent.trim() === 'Телефон').click());
    await setInput('input[id$="-number"]', searchNumber);
    await press('.search-primary-action');
    await waitFor(() => document.body.textContent.includes('Запрос завершён') && document.querySelectorAll('.search-source-link').length === 41);
    await track('.search-tab-active');
    await track('.search-result-list');
    if (cycleNumber === warmupCycles || cycleNumber === warmupCycles + measuredCycles) {
      samples.push({ phase: 'loaded', cycles: cycleNumber - warmupCycles, usedHeapBytes: await measureHeap() });
    }
    await press('.search-tab-active .search-tab-close');
    await waitFor(() => document.querySelectorAll('.search-tab').length === 1 && !document.querySelector('.search-result-list'));

    await navigate('/records');
    await waitFor(() => document.querySelector('.records-table-viewport tbody tr'));
    await track('.records-table-viewport');
    await navigate('/info');
    await waitFor(() => document.querySelector('[role="progressbar"]'));
    await track('[role="progressbar"]');
    await navigate('/settings');
    await track('#connection-title');
    await navigate('/');
    await press('button[aria-label="Добавить заметку"]');
    await track('dialog[open]');
    await press('dialog[open] button[aria-label="Закрыть окно"]');
    await waitFor(() => !document.querySelector('dialog'));
    // Search history is intentionally persisted. Return to the same empty home screen each time.
    await press('button[aria-label="Очистить историю"]');
    await waitFor(() => !document.querySelector('button[aria-label="Очистить историю"]'));
  }

  for (let warmup = 0; warmup < warmupCycles; warmup++) await cycle();
  await sample(0);
  for (let cycles = 1; cycles <= measuredCycles; cycles++) {
    await cycle();
    if (cycles % 6 === 0) await sample(cycles);
  }
}

// Exercise document replacement on a real WebContents while the service owns a SQLite worker.
export async function checkReloadCleanup(contents, navigate) {
  const { SearchHandler } = await import('../src/main/ipc/SearchHandler.js');
  let disposed = false;
  const client = {
    async connect() { return {}; },
    async search(_query, { onChunk }) {
      await onChunk([{ object_data: { source_name: 'fixture', fields: { value: 'test' } } }]);
      return { returned_hits: 1, total_hits: 1 };
    },
    dispose() { disposed = true; },
  };
  const handler = new SearchHandler({}, { createClient: () => client });
  try {
    await handler.sessions.create(1, contents);
    await handler.run(contents, 1, { number: '1234%' }, true);
    const spool = await handler.diskResults.owners.get(contents).tabs.get(1).spool;
    await navigate('/settings');
    assert.equal((await spool.summary()).recordCount, 1);
    assert.equal(disposed, false);

    const loaded = once(contents, 'did-finish-load', { signal: AbortSignal.timeout(10000) });
    contents.reload();
    await loaded;
    await Promise.all(handler.diskResults.cleanups);
    assert.equal(disposed, true);
    assert.equal(handler.diskResults.owners.has(contents), false);
    assert.equal(spool.worker.threadId, -1);
    await assert.rejects(access(spool.directory), { code: 'ENOENT' });
  } finally {
    await handler.shutdown();
  }
}
