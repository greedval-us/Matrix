import type { RecordsOperation as Operation, UnaryMethod, RequestFor, ReplyFor, TransportOptions } from './recordsGrpc';
import { grpc, loadProto } from '../../utils/grpcLoader.ts';
import { createApiKeyMetadata, createGrpcChannelOptions, deadlineAfter, rpcPath } from '../../utils/grpcConnection.ts';
import { ConfigurationError, RecordsError, safeError } from './recordsErrors.ts';
import { RECORDS_TRANSFER_LIMITS } from './recordsTransferPolicy.ts';

export function unary<M extends UnaryMethod>(operation: Operation, method: M, request: RequestFor<M>): Promise<ReplyFor<M>> {
  return new Promise((resolve, reject) => {
    const call = operation.client[method](request, operation.metadataFor(method), operation.options, (error, response) => {
      if (error) return reject(error);
      if (response === undefined) return reject(new RecordsError('Сервер не вернул ответ.'));
      resolve(response);
    });
    operation.calls.add(call);
  });
}

// Each operation uses current settings and owns its calls until the last stream closes.
export class RecordsTransport {
  operations: Set<Operation> = new Set();
  closed = false;

  private readonly connectionService: TransportOptions['connectionService'];
  private readonly grpc: typeof grpc;
  private readonly loadProto: Required<NonNullable<TransportOptions['dependencies']>>['loadProto'];

  constructor({ connectionService, dependencies = {} }: TransportOptions) {
    this.connectionService = connectionService;
    this.grpc = dependencies.grpc ?? grpc;
    this.loadProto = dependencies.loadProto ?? loadProto;
  }

  async open(fileOperation = false) {
    if (this.closed) throw new RecordsError('Клиент записей закрыт.');
    let config;
    try { config = await this.connectionService.getResolvedConfig(); }
    catch { throw new ConfigurationError('Проверьте настройки подключения к серверу записей.'); }
    if (this.closed) throw new RecordsError('Клиент записей закрыт.');
    const credentials = this.grpc.credentials.createSsl(config.caCertificate);
    const options = createGrpcChannelOptions(config);
    const proto = this.loadProto('records.proto');
    const client = new proto.matrix.records.v1.Records(config.endpoint, credentials, options);
    const timeout = Math.max(config.connectionTimeoutMs, fileOperation ? RECORDS_TRANSFER_LIMITS.timeoutMs : 0);
    const operation: Operation = {
      client,
      metadataFor: method => {
        // grpc-js attaches the RPC path to each method at runtime.
        const rpc = client[method];
        return createApiKeyMetadata(this.grpc, config, rpcPath(rpc));
      },
      options: { deadline: deadlineAfter(timeout) },
      calls: new Set(), controller: new AbortController(), source: null,
    };
    this.operations.add(operation);
    return operation;
  }

  finish(operation: Operation) {
    if (!this.operations.delete(operation)) return;
    operation.controller.abort(new RecordsError('Операция с записями отменена.'));
    operation.source?.destroy();
    for (const call of operation.calls) call.cancel();
    operation.client.close();
  }

  async execute<T>(callback: (operation: Operation) => Promise<T>, fileOperation = false) {
    let operation;
    try { operation = await this.open(fileOperation); return await callback(operation); }
    catch (error) { throw safeError(error); }
    finally { if (operation) this.finish(operation); }
  }

  shutdown() {
    this.closed = true;
    for (const operation of this.operations) this.finish(operation);
  }
}
