import { createHash } from 'node:crypto';
import { grpc, loadProto } from '../../utils/grpcLoader.ts';
import { createApiKeyMetadata, createGrpcChannelOptions, deadlineAfter, rpcPath } from '../../utils/grpcConnection.ts';
import { RELEASE_CHUNK_BYTES, validateRelease } from './releasePolicy.ts';
import type { Release, ReleaseRepository, ReleaseTarget } from './releasePolicy.ts';
import type { Release__Output } from '../../../../.cache/proto/matrix/releases/v1/Release';
import type { DownloadChunk__Output } from '../../../../.cache/proto/matrix/releases/v1/DownloadChunk';
import type { ClientConstructor, GrpcConfig, GrpcConnection } from '../../utils/grpcConnection';

type Cancelable = Pick<grpc.ClientUnaryCall, 'cancel'>;
type DownloadRequest = Pick<Release, 'platform' | 'arch' | 'kind' | 'version' | 'sha256'>;
interface ReleasesClient {
  close(): void;
  getLatest(target: ReleaseTarget, metadata: grpc.Metadata, options: grpc.CallOptions, callback: grpc.requestCallback<Release__Output>): Cancelable;
  download(request: DownloadRequest, metadata: grpc.Metadata, options: grpc.CallOptions): AsyncIterable<DownloadChunk__Output> & Cancelable;
}

type ReleaseLoader = (file: 'releases.proto') => { matrix: { releases: { v1: { Releases: ClientConstructor<ReleasesClient> } } } };

interface Options {
  connectionService: GrpcConnection;
  dependencies?: { grpc?: typeof grpc; loadProto?: ReleaseLoader };
}

interface Operation {
  client: ReleasesClient;
  fingerprint: string;
  calls: Set<Pick<grpc.ClientUnaryCall, 'cancel'>>;
  options: grpc.CallOptions;
  metadataFor(method: 'getLatest' | 'download'): grpc.Metadata;
}

function authority(config: GrpcConfig) {
  return createHash('sha256').update(JSON.stringify([config.endpoint, config.tlsServerName, config.apiKey])).update(config.caCertificate).digest('hex');
}

export class GrpcReleaseRepository implements ReleaseRepository {
  private readonly connectionService: Options['connectionService'];
  private readonly grpc: typeof grpc;
  private readonly loadProto: ReleaseLoader;
  private source?: string;
  private readonly operations = new Set<Operation>();
  private closed = false;

  constructor({ connectionService, dependencies = {} }: Options) {
    this.connectionService = connectionService;
    this.grpc = dependencies.grpc || grpc;
    this.loadProto = dependencies.loadProto || loadProto;
  }

  async open(download = false) {
    if (this.closed) throw new Error('Клиент обновлений закрыт.');
    const config = await this.connectionService.getResolvedConfig();
    if (this.closed) throw new Error('Клиент обновлений закрыт.');
    const fingerprint = authority(config);
    if (download && fingerprint !== this.source) throw new Error('Настройки подключения изменились. Проверьте обновления заново.');
    const Client = this.loadProto('releases.proto').matrix.releases.v1.Releases;
    const client = new Client(config.endpoint, this.grpc.credentials.createSsl(config.caCertificate), createGrpcChannelOptions(config));
    const operation: Operation = { client, fingerprint, calls: new Set(), options: { deadline: deadlineAfter(download ? 60 * 60 * 1000 : config.connectionTimeoutMs) },
      metadataFor: method => createApiKeyMetadata(this.grpc, config, rpcPath(client[method])) };
    this.operations.add(operation);
    return operation;
  }

  private finish(operation: Operation) {
    if (!this.operations.delete(operation)) return;
    for (const call of operation.calls) call.cancel();
    operation.client.close();
  }

  async getLatest(target: ReleaseTarget) {
    const operation = await this.open();
    try {
      const release = await new Promise<Release__Output>((resolve, reject) => {
        const call = operation.client.getLatest(target, operation.metadataFor('getLatest'), operation.options, (error, result) => {
          if (error) reject(error);
          else if (result) resolve(result);
          else reject(new Error('Missing release metadata'));
        });
        operation.calls.add(call);
      });
      this.source = operation.fingerprint;
      return release;
    } finally { this.finish(operation); }
  }

  async *download(release: Release, { signal }: { signal: AbortSignal }) {
    signal.throwIfAborted();
    const operation = await this.open(true);
    let abort;
    try {
      signal.throwIfAborted();
      const request = { platform: release.platform, arch: release.arch, kind: release.kind, version: release.version, sha256: release.sha256 };
      const call = operation.client.download(request, operation.metadataFor('download'), operation.options);
      operation.calls.add(call);
      abort = () => call.cancel();
      signal.addEventListener('abort', abort, { once: true });
      let header = false;
      for await (const frame of call) {
        signal.throwIfAborted();
        if (!header) {
          if (!frame.release || frame.data) throw new Error('Сервер не вернул описание файла обновления.');
          const actual = validateRelease(frame.release, release);
          const fields: (keyof Release)[] = ['version', 'sha256', 'size', 'name'];
          if (fields.some(key => actual[key] !== release[key])) throw new Error('Сервер вернул другой файл обновления.');
          header = true;
        } else {
          if (frame.release || !Buffer.isBuffer(frame.data) || !frame.data.length || frame.data.length > RELEASE_CHUNK_BYTES) throw new Error('Некорректный поток обновления.');
          yield frame.data;
        }
      }
      if (!header) throw new Error('Пустой ответ сервера обновлений.');
    } finally {
      if (abort) signal.removeEventListener('abort', abort);
      this.finish(operation);
    }
  }

  shutdown() { this.closed = true; for (const operation of this.operations) this.finish(operation); }
}
