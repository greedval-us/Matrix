import type { Note, Task, HistoryItem } from '../../shared/ipc/desktop';

export type Collections = { notes: Note; tasks: Task; history: HistoryItem };
type Item = Pick<Note, 'id' | 'createdAt' | 'updatedAt'>;

function isItem(value: unknown): value is Item {
  return typeof value === 'object' && value !== null &&
    'id' in value && typeof value.id === 'string' &&
    'createdAt' in value && typeof value.createdAt === 'string' &&
    (!('updatedAt' in value) || typeof value.updatedAt === 'string');
}

function isNote(value: unknown): value is Note {
  return isItem(value) && 'text' in value && typeof value.text === 'string';
}

const validators: { [K in keyof Collections]: (value: unknown) => value is Collections[K] } = {
  notes: isNote,
  tasks: (value): value is Task => isNote(value) &&
    'title' in value && typeof value.title === 'string' &&
    'done' in value && typeof value.done === 'boolean',
  history: (value): value is HistoryItem => isItem(value) &&
    'key' in value && typeof value.key === 'string' &&
    'value' in value && typeof value.value === 'string',
};

export function readItem<K extends keyof Collections>(key: K, value: unknown): Collections[K] {
  if (!validators[key](value)) throw new Error('Некорректная запись коллекции ' + key);
  return value;
}

export function readCollection<K extends keyof Collections>(key: K, value: unknown): Collections[K][] {
  if (value === undefined) return [];
  if (Array.isArray(value) && value.every(validators[key])) return value;
  // Never overwrite unreadable user data with an empty collection.
  throw new Error('Повреждена коллекция ' + key);
}
