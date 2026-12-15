export type SaveResult = { cancelled: true; saved: false } | { cancelled: false; saved: true };
export type Filters = { name: string; extensions: string[] }[];
export type FileData = string | Uint8Array | ArrayBuffer;
