import type { RecordsRepository } from '../../src/main/services/records/recordsRepository';
import type { GrpcRecordsRepository } from '../../src/main/services/records/GrpcRecordsRepository.ts';
import type { UnavailableRecordsRepository } from '../../src/main/services/records/UnavailableRecordsRepository.ts';
import type { RecordsService } from '../../src/main/services/RecordsService.ts';
import type { RecordOperations } from '../../src/main/ipc/handlers';
import type { RecordsOperation } from '../../src/main/services/records/recordsGrpc';
import { unary } from '../../src/main/services/records/RecordsTransport.ts';

declare const grpc: GrpcRecordsRepository;
declare const fallback: UnavailableRecordsRepository;
declare const service: RecordsService;
const repositories: RecordsRepository[] = [grpc, fallback];
const operations: RecordOperations = service;
void repositories;
void operations.uploadFiles({ rowId: '1' });
// @ts-expect-error The native file picker in main owns local paths.
void operations.uploadFiles({ rowId: '1', files: [{ path: 'example.txt' }] });
// @ts-expect-error IPC exposes the save outcome only.
void operations.downloadFile({ rowId: '1', fileId: '2' }).then(result => result.stream);

// Check the concrete adapter too. An inferred Promise<any> satisfies the interface.
// @ts-expect-error A record ID must stay a string across IPC and gRPC.
void grpc.updateRecord({ rowId: 1, values: { note: 'edited' } });
// @ts-expect-error Record fields belong to values, not the response root.
(await grpc.updateRecord({ rowId: '1', values: { note: 'edited' } })).note;
// @ts-expect-error Capabilities use the mapped IPC property name.
(await grpc.getCapabilities()).column_filters;

declare const operation: RecordsOperation;
// @ts-expect-error The transport accepts protobuf field names only.
void unary(operation, 'listRecords', { pageSize: 50 });
// @ts-expect-error A deletion returns a confirmation, never a record.
(await unary(operation, 'deleteRecord', { id: '1' })).values;
// @ts-expect-error Streaming methods cannot be invoked as unary calls.
void unary(operation, 'uploadFiles', {});
