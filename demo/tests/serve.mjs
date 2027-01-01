// Sirve dist/ como GitHub Pages: dentro de /Eventflow/ y con 404.html para lo que no existe.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../dist', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2' };

export function serve(port) {
  const server = createServer(async (request, response) => {
    const { pathname, search } = new URL(request.url, 'http://localhost');
    const send = async (status, file) => { response.writeHead(status, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }); response.end(await readFile(file)); };
    if (!pathname.startsWith('/Eventflow/')) { response.writeHead(404); return response.end('Fuera de la demo'); }
    const file = join(dist, normalize(decodeURIComponent(pathname.slice('/Eventflow'.length))));
    const info = await stat(file).catch(() => null);
    if (info?.isDirectory() && !pathname.endsWith('/')) { response.writeHead(301, { location: `${pathname}/${search}` }); return response.end(); }
    const target = info?.isDirectory() ? join(file, 'index.html') : file;
    return send(...((await stat(target).catch(() => null)) ? [200, target] : [404, join(dist, '404.html')]));
  });
  return new Promise((resolve) => { server.listen(port, () => resolve(server)); });
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await serve(4173);
  console.log('Demo en http://localhost:4173/Eventflow/');
}
