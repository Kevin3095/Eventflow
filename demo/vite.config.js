// Construye la demo con el código de la aplicación (../app, ../components, ../lib) sin modificarlo.
// Lo que necesita un servidor se sustituye aquí por piezas que funcionan en el navegador (src/shims).
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, normalizePath } from 'vite';

const demo = normalizePath(fileURLToPath(new URL('.', import.meta.url))).replace(/\/$/, '');
const project = dirname(demo);
const shim = (name) => `${demo}/src/shims/${name}.js`;

const MODULES = {
  pg: 'pg', sharp: 'sharp', 'next/link': 'next-link', 'next/image': 'next-image', 'next/navigation': 'next-navigation',
  'next/headers': 'next-headers', 'next/cache': 'next-cache', 'next/server': 'next-server',
  'node:crypto': 'node-crypto', 'node:fs/promises': 'node-fs', 'node:path': 'node-path',
};
const FILES = {
  [`${project}/lib/password.mjs`]: shim('password'), [`${project}/lib/photo-options.ts`]: shim('photo-options'), [`${project}/lib/pdf-fonts.ts`]: shim('pdf-fonts'),
};

const isAction = (file) => /\/actions\.ts$/.test(file) && readFileSync(file, 'utf8').startsWith("'use server'");

function eventflow() {
  return {
    name: 'eventflow-demo',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      const from = importer?.split('?')[0];
      if (Object.hasOwn(MODULES, source)) return shim(MODULES[source]);
      // Los enlaces y formularios de la aplicación empiezan por «/»: aquí se les añade la carpeta de Pages.
      if (source === 'react/jsx-runtime' && from !== shim('jsx-runtime')) return shim('jsx-runtime');
      if (!/^[@./]|^[A-Za-z]:/.test(source) || source.startsWith('@electric') || source.startsWith('@noble')) return null;
      const target = source.startsWith('@/') ? `${project}/${source.slice(2)}` : source;
      const found = await this.resolve(target, importer, { ...options, skipSelf: true });
      if (!found) return null;
      const file = normalizePath(found.id.split('?')[0]);
      if (FILES[file] && from !== FILES[file]) return FILES[file];
      // Las acciones de servidor se envuelven, como hace Next.js: redirigen y actualizan la pantalla al terminar.
      if (file.startsWith(`${project}/app/`) && !found.id.includes('?') && isAction(file)) return `${file}?action`;
      return found;
    },
    load(id) {
      if (!id.endsWith('?action')) return null;
      const file = id.slice(0, -'?action'.length);
      const names = [...readFileSync(file, 'utf8').matchAll(/^export async function (\w+)/gm)].map((m) => m[1]);
      return `import * as actions from ${JSON.stringify(`${file}?original`)};
        import { action } from ${JSON.stringify(`${demo}/src/router.jsx`)};
        ${names.map((n) => `export const ${n} = action(actions.${n});`).join('\n')}`;
    },
    transform(code, id) {
      if (normalizePath(id) !== `${project}/components/access-link.tsx`) return null;
      const changed = code.replace('${window.location.origin}', '${process.env.SITE_URL}');
      if (changed === code) throw new Error('components/access-link.tsx ha cambiado: revisa demo/vite.config.js');
      return { code: changed, map: null };
    },
  };
}

// Pages no conoce las rutas de la aplicación. Las fijas tienen su propia página; las demás usan 404.html.
function staticRoutes() {
  return {
    name: 'eventflow-routes',
    closeBundle() {
      const out = join(demo, 'dist');
      const walk = (dir, route) => {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
          if (entry.isDirectory() && !entry.name.startsWith('[')) walk(join(dir, entry.name), entry.name.startsWith('(') ? route : join(route, entry.name));
          if (entry.name !== 'page.tsx' || !route) continue;
          mkdirSync(join(out, route), { recursive: true });
          copyFileSync(join(out, 'index.html'), join(out, route, 'index.html'));
        }
      };
      walk(join(project, 'app'), '');
      copyFileSync(join(out, 'index.html'), join(out, '404.html'));
    },
  };
}

const migrations = readdirSync(join(project, 'supabase/migrations')).sort().map((f) => readFileSync(join(project, 'supabase/migrations', f), 'utf8'));
const version = createHash('sha256').update([...migrations, readFileSync(join(demo, 'src/seed.js'), 'utf8')].join('\n').replace(/\r/g, '')).digest('hex').slice(0, 12);

export default defineConfig({
  root: demo,
  base: process.env.DEMO_BASE ?? '/Eventflow/',
  plugins: [eventflow(), staticRoutes()],
  resolve: { dedupe: ['react', 'react-dom', 'buffer', 'lucide-react', 'uqr', 'jsqr', 'fflate', 'pdf-lib', '@pdf-lib/fontkit'] },
  define: { 'process.env.NODE_ENV': '"production"', 'process.env': 'globalThis.demoEnv', __VERSION__: JSON.stringify(version) },
  optimizeDeps: { exclude: ['@electric-sql/pglite'] },
  build: {
    // Avisos de «use client» y del propio PGlite: no afectan a esta versión.
    rolldownOptions: { onwarn: (warning, warn) => { if (!['MODULE_LEVEL_DIRECTIVE', 'EVAL'].includes(warning.code)) warn(warning); } },
    target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 2000,
  },
});
