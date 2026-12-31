// Carpeta en memoria con copia en IndexedDB: fotos y correos no caben en localStorage.
import { Buffer } from 'buffer';

const files = new Map();
const listeners = new Set();
let store;

const wait = (request) => new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
const table = (mode) => store?.transaction('files', mode).objectStore('files');
const changed = () => listeners.forEach((fn) => fn());

export async function openFiles() {
  try {
    const request = indexedDB.open('eventflow-demo', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('files');
    store = await wait(request);
    const [names, data] = await Promise.all([wait(table('readonly').getAllKeys()), wait(table('readonly').getAll())]);
    names.forEach((name, i) => files.set(name, data[i]));
  } catch (error) {
    console.warn('Las fotos y los correos se perderán al cerrar la página:', error?.message);
  }
}
export async function clearFiles() {
  files.clear();
  if (store) await wait(table('readwrite').clear());
  changed();
}
export const onFiles = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const listFiles = (folder) => [...files.keys()].filter((name) => name.startsWith(`${folder}/`));
export const fileBytes = (path) => files.get(path);

export const mkdir = async () => {};
export async function writeFile(path, data) {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
  files.set(path, bytes);
  if (store) await wait(table('readwrite').put(bytes, path));
  changed();
}
const missing = () => Object.assign(new Error('No existe'), { code: 'ENOENT' });
export async function readFile(path) {
  if (!files.has(path)) throw missing();
  return Buffer.from(files.get(path));
}
export async function readdir(folder) {
  const names = listFiles(folder).map((name) => name.slice(folder.length + 1));
  if (!names.length) throw missing();
  return names;
}
export async function rm(folder) {
  for (const name of listFiles(folder)) {
    files.delete(name);
    if (store) await wait(table('readwrite').delete(name));
  }
  changed();
}
