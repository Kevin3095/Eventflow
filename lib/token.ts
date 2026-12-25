import { createHash, randomBytes } from 'node:crypto';

/** Código de un enlace secreto: 256 bits al azar. En la base de datos solo se guarda su huella. */
export const newToken = () => randomBytes(32).toString('base64url');
export const digest = (token: string) => createHash('sha256').update(token).digest('hex');
