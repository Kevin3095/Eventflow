// Dónde están los archivos de las fotos: una carpeta de este ordenador o, si se configura, un almacén
// privado de Supabase. Cada foto es una carpeta con su original y sus copias.
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

export type Storage = {
  write(id: string, name: string, data: Buffer, type: string): Promise<void>;
  /** Null si no existe. */
  read(id: string, name: string): Promise<Buffer | null>;
  names(id: string): Promise<string[]>;
  remove(id: string): Promise<void>;
};

const folder = (id: string) => resolve(/* turbopackIgnore: true */ process.env.PHOTOS_DIR ?? '.local/fotos', id);
const missing = (error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; };

const disk: Storage = {
  async write(id, name, data) {
    await mkdir(folder(id), { recursive: true });
    await writeFile(join(/* turbopackIgnore: true */ folder(id), name), data);
  },
  read: (id, name) => readFile(join(/* turbopackIgnore: true */ folder(id), name)).catch(missing),
  names: async (id) => (await readdir(folder(id)).catch(missing)) ?? [],
  remove: (id) => rm(folder(id), { recursive: true, force: true, maxRetries: 5 }),
};

function supabase(base: string, key: string): Storage {
  const bucket = process.env.SUPABASE_BUCKET ?? 'fotos';
  // Las claves nuevas (sb_secret_…) solo van en «apikey»; las antiguas, también como autorización.
  const auth: Record<string, string> = key.startsWith('sb_') ? { apikey: key } : { apikey: key, authorization: `Bearer ${key}` };
  const call = (path: string, init: RequestInit = {}) => fetch(`${base.replace(/\/+$/, '')}/storage/v1/object${path}`, {
    ...init, signal: AbortSignal.timeout(30_000), headers: { ...auth, ...init.headers },
  });
  const json = (body: unknown) => ({ body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
  const check = async (response: Response) => {
    if (!response.ok) throw new Error(`el almacén de fotos respondió ${response.status}`);
    return response;
  };
  const names = async (id: string) => (await (await check(await call(`/list/${bucket}`,
    { method: 'POST', ...json({ prefix: id, limit: 100 }) }))).json() as { name: string }[]).map((f) => f.name);
  return {
    async write(id, name, data, type) {
      await check(await call(`/${bucket}/${id}/${name}`, { method: 'POST', body: new Uint8Array(data), headers: { 'content-type': type } }));
    },
    async read(id, name) {
      const response = await call(`/authenticated/${bucket}/${id}/${name}`);
      // Supabase contesta 400, y no 404, cuando el archivo no existe.
      if (response.status === 404 || response.status === 400) return null;
      return Buffer.from(await (await check(response)).arrayBuffer());
    },
    names,
    async remove(id) {
      const files = await names(id);
      if (files.length) await check(await call(`/${bucket}`, { method: 'DELETE', ...json({ prefixes: files.map((name) => `${id}/${name}`) }) }));
    },
  };
}

export const storage = (): Storage => (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_KEY
  ? supabase(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY) : disk);

/** Bytes que admite el almacén, o null si no hay límite: en este ordenador manda el disco. */
export const storageLimit = () => (process.env.PHOTOS_LIMIT_MB ? Number(process.env.PHOTOS_LIMIT_MB) * 1024 ** 2 : null);
