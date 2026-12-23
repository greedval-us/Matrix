import type { CallOptions, ClientUnaryCall, Metadata, requestCallback } from '@grpc/grpc-js';
import type { Readable } from 'node:stream';
import type { RecordsClient } from '../../../../.cache/proto/matrix/records/v1/Records';
import type { GrpcConnection, ClientConstructor } from '../../utils/grpcConnection';
import type { grpc } from '../../utils/grpcLoader.ts';

export interface TransportOptions {
  connectionService: GrpcConnection;
  dependencies?: { grpc?: typeof grpc; loadProto?: (file: 'records.proto') =>
    { matrix: { records: { v1: { Records: ClientConstructor<RecordsOperation['client']> } } } } };
}

export type UnaryMethod = 'getCapabilities' | 'listRecords' | 'listFiles' | 'createRecord'
  | 'updateRecord' | 'deleteRecord' | 'removeFile';

// The generated client's last unary overload is (request, callback).
export type RequestFor<M extends UnaryMethod> = Parameters<RecordsClient[M]>[0];
type CallbackFor<M extends UnaryMethod> = Parameters<RecordsClient[M]>[1];
export type ReplyFor<M extends UnaryMethod> = NonNullable<Parameters<CallbackFor<M>>[1]>;

type UnaryCalls = {
  [M in UnaryMethod]: (request: RequestFor<M>, metadata: Metadata, options: CallOptions,
    callback: requestCallback<ReplyFor<M>>) => Pick<ClientUnaryCall, 'cancel'>;
};

export interface UploadCall {
  write(frame: import('../../../../.cache/proto/matrix/records/v1/UploadChunk').UploadChunk): boolean;
  on(event: 'error', listener: (error: Error) => void): void;
  once(event: 'drain', listener: () => void): void;
  removeListener(event: 'drain', listener: () => void): void;
  end(): void;
  cancel(): void;
}
export interface RecordsOperation {
  client: UnaryCalls & {
    close(): void;
    uploadFiles(metadata: Metadata, options: CallOptions, callback: Parameters<RecordsClient['uploadFiles']>[0]): UploadCall;
    downloadFile(request: Parameters<RecordsClient['downloadFile']>[0], metadata: Metadata, options: CallOptions):
      Pick<ReturnType<RecordsClient['downloadFile']>, 'cancel' | typeof Symbol.asyncIterator>;
  };
  metadataFor(method: UnaryMethod | 'uploadFiles' | 'downloadFile'): Metadata;
  options: CallOptions;
  calls: Set<Pick<ClientUnaryCall, 'cancel'>>;
  controller: AbortController;
  source: Readable | null;
}
