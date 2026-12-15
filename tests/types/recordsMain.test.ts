import type { RecordsRepository } from '../../src/main/services/records/recordsRepository';
import type { GrpcRecordsRepository } from '../../src/main/services/records/GrpcRecordsRepository.js';
import type { UnavailableRecordsRepository } from '../../src/main/services/records/UnavailableRecordsRepository.js';
import type { RecordsService } from '../../src/main/services/RecordsService.js';
import type { RecordOperations } from '../../src/main/ipc/handlers';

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
