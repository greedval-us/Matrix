const loaders = {
  Regular: () => import('../../../../.cache/pdf/Roboto-Regular.ts'),
  Medium: () => import('../../../../.cache/pdf/Roboto-Medium.ts'),
  Italic: () => import('../../../../.cache/pdf/Roboto-Italic.ts'),
};
type Face = keyof typeof loaders;

async function unpack(face: Face) {
  const { default: encoded } = await loaders[face]();
  const bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

const cache = new Map<Face, Promise<Uint8Array>>();

function font(face: Face) {
  const existing = cache.get(face);
  if (existing) return existing;
  const pending = unpack(face).catch((error: unknown) => {
    cache.delete(face);
    throw error;
  });
  cache.set(face, pending);
  return pending;
}

export async function pdfFonts(includeItalic: boolean) {
  const faces: Face[] = ['Regular', 'Medium'];
  if (includeItalic) faces.push('Italic');
  const files = await Promise.all(
    faces.map(async (face) => [`Roboto-${face}.ttf`, await font(face)] as const),
  );
  return Object.fromEntries(files);
}
