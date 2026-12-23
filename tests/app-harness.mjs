// Arranca la aplicación con una base de datos temporal y un navegador real (Edge o Chrome).
// Cada archivo de pruebas usa sus propios puertos y carpeta para poder ejecutarse a la vez.
// Capturas opcionales: definir SCREENSHOT_DIR.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { chromium } from 'playwright-core';
import { prepareDatabase, removeLocalPostgres, startLocalPostgres } from '../scripts/local-postgres.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

export async function startApp({ name, port, dbPort }) {
  const base = `http://localhost:${port}`;
  const browserErrors = [];
  let dir, db, admin, next, browser, output = '';

  async function stop() {
    await browser?.close();
    if (next?.pid && next.exitCode === null) {
      const closed = new Promise((resolve) => next.on('close', resolve));
      if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(next.pid), '/t', '/f']);
      else next.kill();
      await closed;
    }
    await admin?.end();
    await db?.stop();
    if (dir) await removeLocalPostgres(dir);
  }

  try {
    dir = await mkdtemp(join(tmpdir(), `eventflow-${name}-`));
    db = await startLocalPostgres(dir, dbPort);
    await prepareDatabase(db);
    await prepareDatabase(db); // Un segundo arranque no debe fallar.
    admin = new pg.Pool({ connectionString: db.adminUrl, max: 2 });
    next = spawn(process.execPath, [join(root, 'node_modules/next/dist/bin/next'), 'dev', '-H', 'localhost', '-p', String(port)], {
      cwd: root, env: { ...process.env, DATABASE_URL: db.appUrl, NEXT_DIST_DIR: `.next-test/${name}`, NEXT_TELEMETRY_DISABLED: '1' },
    });
    for (const stream of [next.stdout, next.stderr]) stream.on('data', (chunk) => { output += chunk; });
    const limit = Date.now() + 60_000;
    while (!(await fetch(`${base}/login`).then((r) => r.ok, () => false))) {
      if (Date.now() > limit || next.exitCode !== null) throw new Error(`La aplicación no arranca:\n${output}`);
      await new Promise((r) => setTimeout(r, 250));
    }
    browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : 'chrome' });
    // Zona horaria distinta a propósito: las horas deben seguir siendo las de Madrid.
    const page = await browser.newPage({ timezoneId: 'America/New_York', viewport: { width: 1280, height: 900 } });
    page.setDefaultTimeout(20_000);
    page.on('pageerror', (error) => browserErrors.push(`${page.url()} ${error.stack}`));
    page.on('console', (m) => { if (m.type() === 'error') browserErrors.push(`${page.url()} ${m.text()}`); });
    page.on('dialog', (dialog) => dialog.accept());
    const shot = async (file) => {
      // caret: 'initial' evita que la captura modifique los campos antes de que cargue React.
      if (process.env.SCREENSHOT_DIR) await page.screenshot({ caret: 'initial', path: join(process.env.SCREENSHOT_DIR, `${file}.png`), fullPage: true });
    };
    return {
      base, db, admin, browser, page, browserErrors, shot, stop,
      button: (label) => page.getByRole('button', { name: label, exact: true }),
      see: (text) => page.getByText(text, { exact: true }).first().waitFor(),
      fitsMobile: async (file, url) => {
        await page.setViewportSize({ width: 360, height: 740 });
        await page.goto(url);
        await shot(file);
        const fits = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
        await page.setViewportSize({ width: 1280, height: 900 });
        return fits;
      },
    };
  } catch (error) {
    await stop();
    throw error;
  }
}
