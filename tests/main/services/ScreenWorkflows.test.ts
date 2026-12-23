import { required, config, indexStatus } from './RendererFixtures.ts';
import type { IndexStatus, ConnectionDraft, PublicConfig } from '../../../src/shared/ipc/search';
import test from 'node:test';
import assert from 'node:assert/strict';
import { useConnectionSettings } from '../../../src/renderer/composables/useConnectionSettings.ts';
import {
  useIndexStatus,
  STATUS_POLL_INTERVAL_MS,
} from '../../../src/renderer/composables/useIndexStatus.ts';

test('settings preserve redacted key semantics and recover after failure', async () => {
  let draft: ConnectionDraft | undefined;
  const settings = useConnectionSettings({
    searchAPI: {
      getConfig: async () => config({ endpoint: 'server:50051', hasApiKey: true }),
      setConfig: async (value) => {
        draft = value;
        return { ...config(), ...value, apiKey: undefined, hasApiKey: true };
      },
      testConnection: async () => {
        throw new Error('offline');
      },
    },
  });
  await settings.loadConfig();
  assert.equal(settings.config.value.apiKey, '');
  await settings.saveConfig();
  assert.equal(required(draft).apiKey, '');
  assert.equal(settings.config.value.apiKey, '');
  assert.equal(settings.config.value.hasApiKey, true);
  await settings.testConnection();
  assert.equal(settings.error.value, 'offline');
  assert.equal(settings.busy.value, false);
});

test('editing the tested endpoint clears old feedback and reset restores only the public settings', async () => {
  const settings = useConnectionSettings({
    searchAPI: {
      getConfig: async () => config({ endpoint: 'preview:50051', hasApiKey: true }),
      setConfig: async () => { throw new Error('unexpected save'); },
      testConnection: async () => indexStatus(),
    },
  });
  await settings.loadConfig();
  assert.equal(settings.dirty.value, false);
  await settings.testConnection();
  assert.ok(settings.indexStatus.value);
  settings.config.value.endpoint = 'draft:50051';
  assert.equal(settings.indexStatus.value, null);
  assert.equal(settings.message.value, '');
  settings.config.value.apiKey = 'temporary';
  assert.equal(settings.dirty.value, true);
  settings.resetDraft();
  assert.equal(settings.config.value.endpoint, 'preview:50051');
  assert.equal(settings.config.value.apiKey, '');
  assert.equal(settings.config.value.hasApiKey, true);
  assert.equal(settings.dirty.value, false);
});

test('settings prevent overlapping saves and retain the draft after rejection', async () => {
  const { promise, reject } = Promise.withResolvers<PublicConfig>();
  let calls = 0;
  const settings = useConnectionSettings({
    searchAPI: {
      getConfig: async () => config(),
      setConfig: () => {
        calls++;
        return promise;
      },
      testConnection: async () => indexStatus(),
    },
  });
  await settings.loadConfig();
  settings.config.value.apiKey = 'new-key';
  const saving = settings.saveConfig();
  await settings.saveConfig();
  assert.equal(calls, 1);
  reject(new Error('cannot save'));
  await saving;
  assert.equal(settings.config.value.apiKey, 'new-key');
  assert.equal(settings.saving.value, false);
});

test('settings display the bundled certificate status and only submit the endpoint and key', async () => {
  const drafts: ConnectionDraft[] = [];
  const settings = useConnectionSettings({
    searchAPI: {
      getConfig: async () => ({
        ...config(),
        endpoint: 'server:50051',
        hasBundledCertificate: true,
        caCertificatePath: 'custom-ca.crt',
        pageSize: 250,
        connectionTimeoutMs: 1000,
      }),
      setConfig: async (draft) => {
        drafts.push(draft);
        return config({ hasBundledCertificate: false });
      },
      testConnection: async (draft) => {
        drafts.push(draft);
        return indexStatus();
      },
    },
  });
  await settings.loadConfig();
  assert.equal(settings.certificateLabel.value, 'Встроенный сертификат');
  assert.equal('chooseCertificate' in settings, false);
  await settings.testConnection();
  await settings.saveConfig();
  assert.equal(settings.certificateLabel.value, 'Встроенный сертификат отсутствует');
  assert.deepEqual(drafts, [
    { endpoint: 'server:50051', apiKey: '' },
    { endpoint: 'server:50051', apiKey: '' },
  ]);
});

test('stopping status polling clears its timer and ignores a late response', async () => {
  const { promise, resolve: resolveStatus } = Promise.withResolvers<IndexStatus>();
  let interval: number | undefined, cleared: unknown;
  const view = useIndexStatus({
    searchAPI: {
      getConfig: async () => config({ endpoint: 'server' }),
      getIndexStatus: () => promise,
    },
    scheduler: {
      setInterval(_callback, delay) {
        interval = delay;
        return 7;
      },
      clearInterval: (id) => {
        cleared = id;
      },
    },
  });
  view.start();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(interval, STATUS_POLL_INTERVAL_MS);
  view.stop();
  resolveStatus(indexStatus({ status: 'READY', progress_percent: 100 }));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(cleared, 7);
  assert.equal(view.status.value, null);
  assert.equal(view.loading.value, false);
});

test('status refresh prevents overlap, shows failures and clamps progress', async () => {
  let calls = 0;
  const view = useIndexStatus({
    searchAPI: {
      getConfig: async () => config(),
      getIndexStatus: async () => {
        calls++;
        if (calls === 1) throw new Error('unavailable');
        return indexStatus({ progress_percent: 125 });
      },
    },
  });
  await Promise.all([view.refresh(), view.refresh()]);
  assert.equal(calls, 1);
  assert.equal(view.error.value, 'unavailable');
  assert.equal(view.loading.value, false);
  await view.refresh();
  assert.equal(view.progress.value, 100);
  assert.equal(view.error.value, '');
});
