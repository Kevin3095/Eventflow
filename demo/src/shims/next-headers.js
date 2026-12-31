// La sesión de la demo vive en localStorage, porque aquí no hay servidor que ponga cookies.
const KEY = 'eventflow-demo:sesion';

export const cookies = async () => ({
  get: () => { const value = localStorage.getItem(KEY); return value ? { value } : undefined; },
  set: (_, value) => localStorage.setItem(KEY, value),
  delete: () => localStorage.removeItem(KEY),
});
export const headers = async () => new Headers();
