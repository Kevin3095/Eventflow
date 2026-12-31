import { settled } from '../database.js';

export const connection = async () => {};
/** En el servidor corre tras responder; aquí, en cuanto la pantalla queda libre. */
export const after = (work) => { setTimeout(() => settled(work()), 0); };
