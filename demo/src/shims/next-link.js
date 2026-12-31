import { jsx } from './jsx-runtime.js';

/** La navegación la hace el router de la demo, que atiende los clics en cualquier enlace. */
export default function Link({ href, prefetch, scroll, replace, ...props }) {
  void prefetch;
  return jsx('a', { ...props, href, 'data-scroll': scroll === false ? 'no' : undefined, 'data-replace': replace ? 'si' : undefined });
}
