declare module 'xlsx/xlsx.mjs' {
  interface Archive {
    FullPaths: string[];
  }
  export const CFB: {
    read(bytes: Uint8Array, options: { type: 'array' }): Archive;
    find(archive: Archive, path: string): { content: Uint8Array } | null;
    utils: {
      cfb_new(): Archive;
      cfb_add(archive: Archive, path: string, content: Uint8Array): void;
    };
    write(
      archive: Archive,
      options: { fileType: 'zip'; type: 'array'; compression: boolean },
    ): number[] | Uint8Array;
  };
}
