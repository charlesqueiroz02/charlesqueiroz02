/**
 * Histórico local (IndexedDB). Guarda só o texto e o resumo — nunca a foto —
 * e fica apenas neste aparelho.
 */
import type { Summary } from './summary';

export interface DocRecord {
  id: string;
  createdAt: number;
  title: string;
  text: string;
  summary: Summary;
  origin: 'foto' | 'pdf' | 'imagem' | 'texto';
  ocrConfidence?: number;
}

const DB = 'le-pra-mim';
const STORE = 'docs';
export const MAX_RECORDS = 200;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      const s = req.result.createObjectStore(STORE, { keyPath: 'id' });
      s.createIndex('createdAt', 'createdAt');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    let result: T | undefined;
    if (req) req.onsuccess = () => (result = req.result);
    t.oncomplete = () => {
      db.close();
      resolve(result);
    };
    t.onerror = () => {
      db.close();
      reject(t.error);
    };
  });
}

export async function listDocs(): Promise<DocRecord[]> {
  try {
    const all = (await tx<DocRecord[]>('readonly', (s) => s.getAll())) ?? [];
    return all.sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

export async function saveDoc(doc: DocRecord): Promise<void> {
  await tx('readwrite', (s) => s.put(doc));
  const all = await listDocs();
  for (const old of all.slice(MAX_RECORDS)) await deleteDoc(old.id);
}

export async function deleteDoc(id: string): Promise<void> {
  await tx('readwrite', (s) => s.delete(id));
}

export async function clearDocs(): Promise<void> {
  await tx('readwrite', (s) => s.clear());
}

export function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
