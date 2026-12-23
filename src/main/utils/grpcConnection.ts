import type { ChannelOptions, ChannelCredentials } from '@grpc/grpc-js';
import type { ConnectionDraft } from '../../shared/ipc/search';

export interface GrpcConfig {
  endpoint: string;
  tlsServerName?: string | undefined;
  caCertificate: Buffer;
  connectionTimeoutMs: number;
  pageSize: number;
  apiKey: string;
  signDeviceRequest?(methodPath: string): Record<string, string>;
}

export interface GrpcConnection {
  getResolvedConfig(overrides?: ConnectionDraft): Promise<GrpcConfig>;
}

export type ClientConstructor<T> = new (address: string, credentials: ChannelCredentials, options: ChannelOptions) => T;

export function rpcPath(method: object) {
  return 'path' in method && typeof method.path === 'string' ? method.path : '';
}

const GRPC_MAX_RECEIVE_MESSAGE_BYTES = 32 * 1024 * 1024;

/** Shared channel configuration; each service still owns its transports. */
export function createGrpcChannelOptions(config: Pick<GrpcConfig, 'tlsServerName'>, additionalOptions: ChannelOptions = {}) {
  const options: ChannelOptions = { 'grpc.max_receive_message_length': GRPC_MAX_RECEIVE_MESSAGE_BYTES, ...additionalOptions };
  if (config.tlsServerName) {
    options['grpc.ssl_target_name_override'] = config.tlsServerName;
    options['grpc.default_authority'] = config.tlsServerName;
  }
  return options;
}

export function createApiKeyMetadata(grpc: Pick<typeof import('@grpc/grpc-js'), 'Metadata'>, { apiKey, signDeviceRequest }: { apiKey: string, signDeviceRequest?: (methodPath: string) => Record<string, string> }, methodPath: string) {
  const metadata = new grpc.Metadata();
  metadata.set('x-api-key', apiKey);
  if (signDeviceRequest) {
    if (!methodPath) throw new Error('Missing gRPC method path');
    for (const [key, value] of Object.entries(signDeviceRequest(methodPath))) metadata.set(key, value);
  }
  return metadata;
}

export function deadlineAfter(milliseconds: number) {
  return new Date(Date.now() + milliseconds);
}

export function grpcCode(error: unknown) {
  return error && typeof error === 'object' && 'code' in error && typeof error.code === 'number' ? error.code : undefined;
}
