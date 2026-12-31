import * as runtime from 'react/jsx-runtime';

const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');
const PLACE = { a: 'href', form: 'action' };
const inside = (type, props) => {
  const name = typeof type === 'string' ? PLACE[type] : undefined;
  const value = name && props[name];
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? { ...props, [name]: BASE + value } : props;
};
export const { Fragment } = runtime;
export const jsx = (type, props, key) => runtime.jsx(type, inside(type, props), key);
export const jsxs = (type, props, key) => runtime.jsxs(type, inside(type, props), key);
