// Las sesiones de la demo viven en localStorage, porque aquí no hay servidor que ponga cookies.
const key = (name) => `eventflow-demo:sesion:${name}`;

export const cookies = async () => ({
  get: (name) => { const value = localStorage.getItem(key(name)); return value ? { name, value } : undefined; },
  set: (name, value) => localStorage.setItem(key(name), value),
  delete: (name) => localStorage.removeItem(key(name)),
});
export const headers = async () => new Headers();
