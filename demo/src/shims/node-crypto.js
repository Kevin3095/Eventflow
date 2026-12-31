import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { Buffer } from 'buffer';

const bytes = (data) => (typeof data === 'string' ? new TextEncoder().encode(data) : data);
const url = (buffer) => buffer.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const digest = (result, encoding) => Buffer.from(result).toString(encoding);

export const createHash = () => ({ update: (data) => ({ digest: (encoding) => digest(sha256(bytes(data)), encoding) }) });
export const createHmac = (_, key) => ({ update: (data) => ({ digest: (encoding) => digest(hmac(sha256, bytes(key), bytes(data)), encoding) }) });
export const randomUUID = () => crypto.randomUUID();
export function randomBytes(size) {
  const buffer = Buffer.from(crypto.getRandomValues(new Uint8Array(size)));
  // El paquete «buffer» no conoce base64url.
  return { toString: (encoding) => (encoding === 'base64url' ? url(buffer) : buffer.toString(encoding)) };
}
