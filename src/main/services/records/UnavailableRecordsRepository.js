import { RECORDS_UNAVAILABLE_MESSAGE, UNAVAILABLE_RECORDS_CAPABILITIES } from '../../../shared/constants/records.js';

export { RECORDS_UNAVAILABLE_MESSAGE };

// Fallback for a client without a configured records repository.
export class UnavailableRecordsRepository {
  getCapabilities() {
    return { ...UNAVAILABLE_RECORDS_CAPABILITIES };
  }

  readPage() { return { capabilities: this.getCapabilities(), page: null }; }

  /** @returns {never} */
  list() { throw new Error(RECORDS_UNAVAILABLE_MESSAGE); }
  /** @returns {never} */
  listFiles() { throw new Error(RECORDS_UNAVAILABLE_MESSAGE); }
  /** @returns {never} */
  createRecord() { throw new Error(RECORDS_UNAVAILABLE_MESSAGE); }
  /** @returns {never} */
  updateRecord() { throw new Error(RECORDS_UNAVAILABLE_MESSAGE); }
  /** @returns {never} */
  deleteRecord() { throw new Error(RECORDS_UNAVAILABLE_MESSAGE); }
  /** @returns {never} */
  uploadFiles() { throw new Error(RECORDS_UNAVAILABLE_MESSAGE); }
  /** @returns {never} */
  downloadFile() { throw new Error(RECORDS_UNAVAILABLE_MESSAGE); }
  /** @returns {never} */
  removeFile() { throw new Error(RECORDS_UNAVAILABLE_MESSAGE); }
}
