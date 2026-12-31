// PostgreSQL dentro del navegador (PGlite), con las migraciones reales de la aplicación.
// Los datos se copian en localStorage después de cada cambio.
import { PGlite } from '@electric-sql/pglite';
import localSetup from '../../scripts/local-setup.sql?raw';
import { clearFiles } from './shims/node-fs.js';

const KEY = 'eventflow-demo:datos';
const MIGRATIONS = Object.entries(import.meta.glob('../../supabase/migrations/*.sql', { query: '?raw', import: 'default', eager: true }))
  .sort(([a], [b]) => a.localeCompare(b)).map(([, sql]) => sql);

let db, exportSql, saved, timer;

// Hay una sola conexión: cada transacción espera a que termine la anterior.
let queue = Promise.resolve();
function lock() {
  let free;
  const turn = queue;
  queue = new Promise((resolve) => { free = resolve; });
  return turn.then(() => free);
}

// Los mismos tipos que devuelve «pg» en la aplicación.
const localDay = (text) => { const [y, m, d] = text.split('-').map(Number); return new Date(y, m - 1, d); };
const parsers = { 20: (v) => v, 1082: localDay };
const quote = (value) => `"${toText(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
function toText(value) {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return `{${value.map((v) => (v === null || v === undefined ? 'NULL' : Array.isArray(v) ? toText(v) : quote(v))).join(',')}}`;
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}
const serializers = new Proxy({}, { get: () => (value) => value });

async function run(sql, params = []) {
  const result = await db.query(sql, params.map(toText), { parsers, serializers });
  return { rows: result.rows, rowCount: result.rows.length || result.affectedRows || 0 };
}

export class Pool {
  on() {}
  async connect() {
    const free = await lock();
    let open = true;
    return { query: run, release: () => { if (open) { open = false; free(); schedule(); } } };
  }
  async query(sql, params) {
    const client = await this.connect();
    try { return await client.query(sql, params); } finally { client.release(); }
  }
}

/** Consultas de la propia demo, sin las restricciones de la aplicación. */
export async function asOwner(work) {
  const free = await lock();
  try {
    await db.exec('reset role');
    return await work({ query: run, exec: (sql) => db.exec(sql) });
  } finally {
    await db.exec("set role eventflow_app; select set_config('request.jwt.claim.sub', '', false)");
    free();
  }
}

function schedule() {
  clearTimeout(timer);
  timer = setTimeout(save, 300);
}

/** Guarda en localStorage si algo ha cambiado. */
export async function save() {
  clearTimeout(timer);
  const data = await asOwner(async (c) => (await c.query(exportSql)).rows[0].data);
  if (data === saved) return;
  try {
    localStorage.setItem(KEY, `${__VERSION__}\n${data}`);
    saved = data;
  } catch (error) {
    console.warn('No se han podido guardar los datos de la demo:', error.message);
  }
}
/** Espera un trabajo que corre por su cuenta y guarda lo que haya cambiado. */
export const settled = (work) => Promise.resolve(work).catch((error) => console.error(error.message)).then(save);

async function restore(c, text) {
  const data = JSON.parse(text);
  await c.exec('begin; set local session_replication_role = replica');
  await c.exec(`truncate ${Object.keys(data).join(', ')} cascade`);
  for (const [table, rows] of Object.entries(data)) {
    if (!rows) continue;
    const columns = (await c.query(`select string_agg(quote_ident(attname), ', ') as list from pg_attribute
      where attrelid = $1::regclass and attnum > 0 and not attisdropped and attgenerated = ''`, [table])).rows[0].list;
    await c.query(`insert into ${table} (${columns}) overriding system value select ${columns} from json_populate_recordset(null::${table}, $1::json)`, [JSON.stringify(rows)]);
  }
  await c.exec('commit');
  const { rows } = await c.query(`select format('%I.%I', table_schema, table_name) as name, column_name as col from information_schema.columns
    where is_identity = 'YES' and table_schema in ('public', 'accounts', 'private')`);
  for (const { name, col } of rows) {
    await c.exec(`select setval(pg_get_serial_sequence('${name}', '${col}'), coalesce((select max(${col}) from ${name}), 0) + 1, false)`);
  }
}

/** `empty`: hay que poner los datos de ejemplo. `old`: lo guardado ya no sirve y hay que borrarlo. `ready`: listo. */
export async function openDatabase() {
  db = await PGlite.create();
  await db.exec(localSetup);
  for (const sql of MIGRATIONS) await db.exec(sql);
  const { rows } = await db.query(`select format('%I.%I', schemaname, tablename) as name from pg_tables
    where schemaname in ('public', 'accounts', 'private') order by 1`);
  exportSql = `select json_build_object(${rows.map(({ name }) => `'${name}', (select json_agg(t) from ${name} t)`).join(', ')})::text as data`;

  const [version, text] = (localStorage.getItem(KEY) ?? '').split(/\n(.*)/s);
  if (!text) return 'empty';
  if (version !== __VERSION__) return 'old';
  return asOwner(async (c) => {
    try {
      await restore(c, text);
    } catch (error) {
      console.warn('Los datos guardados no se pueden leer; se empieza de nuevo:', error.message);
      return 'old';
    }
    saved = text;
    // Si la última visita fue hace mucho, no quedaría nada a lo que apuntarse.
    const { rowCount } = await c.query("select 1 from public.events where status = 'published' and starts_at > now() limit 1");
    return rowCount ? 'ready' : 'old';
  });
}

export const isStored = (event) => event.key === KEY && event.newValue !== null;

/** Borra lo que se haya cambiado y vuelve a los datos de ejemplo. */
export async function reset() {
  clearTimeout(timer);
  for (const key of Object.keys(localStorage)) if (key.startsWith('eventflow-demo:')) localStorage.removeItem(key);
  await clearFiles();
}
