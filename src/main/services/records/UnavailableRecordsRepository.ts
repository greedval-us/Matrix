import { RECORDS_UNAVAILABLE_MESSAGE, UNAVAILABLE_RECORDS_CAPABILITIES } from '../../../shared/constants/records.ts';

export { RECORDS_UNAVAILABLE_MESSAGE };

// Fallback for a client without a configured records repository.
export class UnavailableRecordsRepository {
  getCapabilities() {
    return { ...UNAVAILABLE_RECORDS_CAPABILITIES };
  }

  readPage() { return { capabilities: this.getCapabilities(), page: null }; }

  list(): never { throw new Error(RECORDS_UNAVAILABLE_MESSAGE); }
  listFiles(): never { throw new Error(RECORDS_UNAVAILABLE_MESSAGE); }
  createRecord(): never { throw new Error(RECORDS_UNAVAILABLE_MESSAGE); }
  updateRecord(): never { throw new Error(RECORDS_UNAVAILABLE_MESSAGE); }
  deleteRecord(): never { throw new Error(RECORDS_UNAVAILABLE_MESSAGE); }
  uploadFiles(): never { throw new Error(RECORDS_UNAVAILABLE_MESSAGE); }
  downloadFile(): never { throw new Error(RECORDS_UNAVAILABLE_MESSAGE); }
  removeFile(): never { throw new Error(RECORDS_UNAVAILABLE_MESSAGE); }
}
