export const join = (...parts) => parts.join('/').replace(/\/+/g, '/');
export const resolve = join;
