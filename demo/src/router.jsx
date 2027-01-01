// Hace en el navegador lo que Next.js hace en el servidor: elegir la página, prepararla y volver a dibujarla tras cada acción.
import { Component, Fragment, cloneElement, isValidElement, useMemo, useSyncExternalStore } from 'react';
import ErrorPage from '../../app/error';
import NotFoundPage from '../../app/not-found';
import { DemoMail } from './bar.jsx';
import { save } from './database.js';

const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');

class Redirect extends Error { constructor(url) { super('Redirección'); this.url = url; } }
class NotFound extends Error {}
export const redirect = (url) => { throw new Redirect(url); };
export const notFound = () => { throw new NotFound('No existe'); };

// ---- Rutas -----------------------------------------------------------------

const APP = '../../app';
const modules = {
  ...import.meta.glob(['../../app/**/page.tsx', '../../app/**/route.ts'], { eager: true }),
  [`${APP}/demo/correos/page.tsx`]: { default: DemoMail, metadata: { title: 'Correos de la demo' } },
};
const layouts = import.meta.glob('../../app/*/**/layout.tsx', { eager: true });

const routes = Object.entries(modules).map(([file, module]) => {
  const folders = file.slice(APP.length + 1).split('/').slice(0, -1);
  const parts = folders.filter((f) => !f.startsWith('('));
  return {
    module, isPage: file.endsWith('page.tsx'), parts, weight: parts.map((p) => (p.startsWith('[') ? '1' : '0')).join(''),
    layouts: folders.map((_, i) => `${APP}/${folders.slice(0, i + 1).join('/')}/layout.tsx`).filter((f) => layouts[f]).map((f) => layouts[f].default),
  };
}).sort((a, b) => a.weight.localeCompare(b.weight));

function match(pathname) {
  const given = pathname.split('/').filter(Boolean);
  for (const route of routes) {
    if (route.parts.length !== given.length) continue;
    const params = {};
    if (route.parts.every((part, i) => (part.startsWith('[') ? ((params[part.slice(1, -1)] = decodeURIComponent(given[i])), true) : part === given[i]))) return { ...route, params };
  }
  return null;
}

// ---- Preparar una página ---------------------------------------------------

const isAsync = (type) => typeof type === 'function' && type.constructor.name === 'AsyncFunction';
const hasElements = (value) => isValidElement(value) || (Array.isArray(value) && value.some(hasElements));

/** Espera a los componentes que consultan datos, que React solo admite en el servidor. */
async function prepare(node) {
  if (Array.isArray(node)) return Promise.all(node.map(prepare));
  if (!isValidElement(node)) return node;
  if (isAsync(node.type)) return <Fragment key={node.key}>{await prepare(await node.type(node.props))}</Fragment>;
  const changed = Object.entries(node.props).filter(([, value]) => hasElements(value));
  if (!changed.length) return node;
  const props = Object.fromEntries(await Promise.all(changed.map(async ([name, value]) => [name, await prepare(value)])));
  const { children, ...rest } = props;
  if (children === undefined) return cloneElement(node, rest);
  return Array.isArray(children) ? cloneElement(node, rest, ...children) : cloneElement(node, rest, children);
}

function search(url) {
  const values = {};
  for (const key of new Set(url.searchParams.keys())) {
    const all = url.searchParams.getAll(key);
    values[key] = all.length > 1 ? all : all[0];
  }
  return values;
}

async function build(url) {
  const route = match(url.pathname);
  if (!route?.isPage) return { title: 'Página no encontrada', view: <NotFoundPage /> };
  const { module, params } = route;
  const props = () => ({ params: Promise.resolve(params), searchParams: Promise.resolve(search(url)) });
  try {
    let view = <Fragment key={url.pathname}>{await prepare(await module.default(props()))}</Fragment>;
    for (const Layout of route.layouts.toReversed()) view = await prepare(await Layout({ children: view, params: Promise.resolve(params) }));
    const { title } = module.metadata ?? await module.generateMetadata?.(props()) ?? {};
    return { title: title?.absolute ?? title, view };
  } catch (error) {
    if (error instanceof NotFound) return { title: 'Página no encontrada', view: <NotFoundPage /> };
    throw error;
  }
}

// ---- Navegación ------------------------------------------------------------

/** Dirección sin la carpeta de Pages: la que conoce la aplicación. */
function appUrl(href) {
  const url = new URL(href, location.href);
  if (url.pathname === BASE || url.pathname.startsWith(`${BASE}/`)) url.pathname = url.pathname.slice(BASE.length) || '/';
  if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, '');
  return url;
}
const publicHref = (url) => BASE + url.pathname + url.search + url.hash;

let state = { path: appUrl(location.href).pathname, view: null };
let latest = 0;
const listeners = new Set();
const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const useRouterState = () => useSyncExternalStore(subscribe, () => state);
export const usePathname = () => useRouterState().path;

// Como en Next.js, también se entera de los cambios hechos directamente con history.pushState.
const searchListeners = new Set();
const searchChanged = () => searchListeners.forEach((fn) => fn());
const subscribeSearch = (fn) => { searchListeners.add(fn); return () => searchListeners.delete(fn); };
export function useSearchParams() {
  const text = useSyncExternalStore(subscribeSearch, () => location.search);
  return useMemo(() => new URLSearchParams(text), [text]);
}

async function show(url) {
  const turn = ++latest;
  let next;
  try {
    next = await build(url);
  } catch (error) {
    if (error instanceof Redirect) return turn === latest ? navigate(error.url, { replace: true }) : undefined;
    console.error(error);
    next = { title: 'Algo ha fallado', view: <ErrorPage reset={refresh} /> };
  }
  if (turn !== latest) return; // Ya se ha pedido otra página.
  document.title = next.title ? `${next.title} · EventFlow` : 'EventFlow';
  state = { path: url.pathname, href: url.pathname + url.search, view: next.view, id: turn };
  listeners.forEach((fn) => fn());
  await new Promise((resolve) => { setTimeout(resolve, 0); });
}

export const refresh = () => show(appUrl(location.href));

function scrollFor(url) {
  const target = url.hash && document.getElementById(decodeURIComponent(url.hash.slice(1)));
  if (target) target.scrollIntoView();
  else window.scrollTo({ top: 0, behavior: 'instant' });
}

export async function navigate(href, { replace = false, scroll = true } = {}) {
  const url = appUrl(typeof href === 'string' && href.startsWith('/') && !href.startsWith(`${BASE}/`) ? BASE + href : href);
  if (!replace) history.replaceState({ y: window.scrollY }, '');
  history[replace ? 'replaceState' : 'pushState']({}, '', publicHref(url));
  await show(url);
  if (scroll) scrollFor(url);
}

const router = {
  push: (href, options) => { void navigate(href, options); },
  replace: (href, options) => { void navigate(href, { ...options, replace: true }); },
  refresh: () => { void refresh(); }, back: () => history.back(), forward: () => history.forward(), prefetch: () => {},
};
export const useRouter = () => router;

// ---- Acciones y rutas de descarga -------------------------------------------

/** Una acción de servidor: al terminar se guardan los datos y se vuelve a dibujar la pantalla. */
// Es una «function» porque las páginas la usan mientras este archivo aún se está cargando.
export function action(fn) {
  return async (...args) => {
    let result;
    try {
      result = await fn(...args);
    } catch (error) {
      // Con useActionState, el primer argumento es el estado anterior.
      result = args.length > 1 && args.at(-1) instanceof FormData ? args.at(-2) : {};
      if (error instanceof Redirect) {
        await save();
        await navigate(error.url);
        return result;
      }
      if (!(error instanceof NotFound)) throw error;
    }
    await save();
    await refresh();
    return result;
  };
}

/** Contesta como lo haría una ruta de la aplicación (descargas y subida de fotos). */
async function answer(url, { method = 'GET', body } = {}) {
  const route = match(url.pathname);
  const handler = route && !route.isPage && route.module[method];
  if (!handler) return null;
  const request = { url: url.href, method, headers: new Headers({ host: location.host }), body: body ? [new Uint8Array(await body.arrayBuffer())] : null };
  request.headers.set('origin', location.origin);
  return handler(request, { params: Promise.resolve(route.params) });
}

async function download(url) {
  try {
    const response = await answer(url);
    if (!response.ok) return window.alert(await response.text());
    const link = document.createElement('a');
    link.href = URL.createObjectURL(await response.blob());
    link.download = response.headers.get('content-disposition')?.match(/filename="(.+)"/)?.[1] ?? 'archivo';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    await save();
  } catch (error) {
    if (error instanceof Redirect) return navigate(error.url);
    if (error instanceof NotFound) return navigate('/no-existe');
    throw error;
  }
}

/** Devuelve true si la dirección es de la demo y ya se encarga de ella. */
export function follow(href, options) {
  const raw = new URL(href, location.href);
  if (raw.origin !== location.origin || !(raw.pathname === BASE || raw.pathname.startsWith(`${BASE}/`))) return false;
  const url = appUrl(href);
  const route = match(url.pathname);
  if (route && !route.isPage) void download(url);
  else void navigate(raw.href, options);
  return true;
}

function listen() {
  history.scrollRestoration = 'manual';
  const push = history.pushState.bind(history);
  history.pushState = (...args) => { push(...args); searchChanged(); };
  window.addEventListener('popstate', searchChanged);
  document.addEventListener('click', (e) => {
    const link = e.target.closest?.('a[href]');
    if (!link || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || (link.target && link.target !== '_self')) return;
    const url = new URL(link.href);
    if (url.hash && url.pathname === location.pathname && url.search === location.search) return; // Dentro de la misma página.
    if (follow(link.href, { scroll: link.dataset.scroll !== 'no', replace: link.dataset.replace === 'si' })) e.preventDefault();
  });
  document.addEventListener('submit', (e) => {
    if (e.defaultPrevented || e.target.method !== 'get') return;
    const url = new URL(e.target.action);
    url.search = new URLSearchParams(new FormData(e.target, e.submitter)).toString();
    if (follow(url.href)) e.preventDefault();
  });
  window.addEventListener('popstate', async (e) => {
    const url = appUrl(location.href);
    if (state.href === url.pathname + url.search) return;
    await show(url);
    if (e.state?.y !== undefined) window.scrollTo({ top: e.state.y, behavior: 'instant' });
    else scrollFor(url);
  });
  const network = window.fetch.bind(window);
  window.fetch = async (input, init) => (typeof input === 'string' && input.startsWith('/') && await answer(new URL(input, location.origin), init)) || network(input, init);
}

export async function startRouter() {
  listen();
  await refresh();
}

// ---- Pantalla --------------------------------------------------------------

class Boundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  componentDidUpdate(previous) { if (this.state.error && previous.id !== this.props.id) this.setState({ error: null }); }
  render() { return this.state.error ? <ErrorPage reset={() => void refresh()} /> : this.props.children; }
}
export function Screen() {
  const { view, id } = useRouterState();
  return <Boundary id={id}>{view}</Boundary>;
}
