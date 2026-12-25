// «Cómo llegar»: a partir de un enlace de Google Maps o de una dirección, los enlaces a cada aplicación.
// EventFlow no pide la ubicación de nadie: cada aplicación calcula su ruta.

export type MapLinks = { google: string; apple: string | null; waze: string | null };

const SHORT_HOSTS = ['maps.app.goo.gl', 'goo.gl'];
const LONG_HOST = /^(www\.|maps\.)?google\.(com|es)$/;

/** El enlace, si lo es de Google Maps. Se comprueba siempre: estas direcciones acaban en la web pública. */
function googleMapsUrl(text: string): URL | null {
  let url: URL;
  try { url = new URL(text); } catch { return null; }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.port) return null;
  url.protocol = 'https:';
  const isMap = /^\/maps(\/|$)/.test(url.pathname);
  if (url.hostname === 'maps.app.goo.gl' || url.hostname.startsWith('maps.google.')) {
    return url.hostname === 'maps.app.goo.gl' || LONG_HOST.test(url.hostname) ? url : null;
  }
  return isMap && (url.hostname === 'goo.gl' || LONG_HOST.test(url.hostname)) ? url : null;
}

/** Distingue enlace y dirección. Al compartir desde el móvil, el enlace puede llegar con texto alrededor. */
export function readPlace(text: string): { link: string } | { address: string } | 'invalid' | null {
  const value = text.trim();
  if (!value) return null;
  const found = /(https?:\/\/|\b(?=maps\.app\.goo\.gl\/|goo\.gl\/maps\/|(?:www\.|maps\.)?google\.(?:com|es)\/))\S+/i.exec(value)?.[0];
  if (!found) return /\bwww\.|:\/\//i.test(value) ? 'invalid' : { address: value.replace(/\s+/g, ' ') };
  const url = googleMapsUrl(/^https?:/i.test(found) ? found : `https://${found}`);
  return url ? { link: url.href } : 'invalid';
}

const NUMBER = String.raw`(-?\d{1,3}(?:\.\d+)?)`;
const PAIR = new RegExp(`^(?:loc:)?${NUMBER},\\s*${NUMBER}$`);
function point(lat: string, lng: string) {
  return Math.abs(Number(lat)) <= 90 && Math.abs(Number(lng)) <= 180 ? `${Number(lat)},${Number(lng)}` : null;
}
/** Coordenadas, o «nombre, calle…». Un nombre suelto no basta: otra aplicación podría llevar a otro sitio. */
function destination(text: string): string | null {
  const value = text.trim().replace(/\s+/g, ' ');
  const pair = PAIR.exec(value);
  if (pair) return point(pair[1], pair[2]);
  return value.includes(',') && value.length <= 300 ? value : null;
}

/** Destino escrito en un enlace largo de Google Maps. El punto tras «@» no vale: es el centro de la pantalla. */
export function targetFromLink(link: string): string | null {
  const url = googleMapsUrl(link);
  if (!url || SHORT_HOSTS.includes(url.hostname)) return null;
  const pin = new RegExp(`!3d${NUMBER}!4d${NUMBER}`).exec(url.pathname);
  if (pin) return point(pin[1], pin[2]);
  for (const name of ['destination', 'daddr', 'query', 'q', 'll']) {
    const value = url.searchParams.get(name);
    if (value) return destination(value);
  }
  const place = /^\/maps\/(?:place|search)\/([^/@]+)/.exec(url.pathname)?.[1];
  if (!place) return null;
  try { return destination(decodeURIComponent(place.replaceAll('+', ' '))); } catch { return null; }
}

/**
 * Destino que entienden todas las aplicaciones, o null si no se puede saber.
 * Un enlace corto no dice adónde lleva: se le pregunta a Google, solo a sus direcciones y sin descargar la página.
 */
export async function findTarget(place: string, request: typeof fetch = fetch): Promise<string | null> {
  const read = readPlace(place);
  if (!read || read === 'invalid') return null;
  if ('address' in read) return read.address.slice(0, 300);
  let link = read.link;
  const signal = AbortSignal.timeout(5000);
  try {
    for (let hop = 0; hop < 4 && SHORT_HOSTS.includes(new URL(link).hostname); hop++) {
      const response = await request(link, { redirect: 'manual', signal });
      await response.body?.cancel();
      const next = googleMapsUrl(new URL(response.headers.get('location') ?? '', link).href);
      if (!next || next.href === link) return null;
      link = next.href;
    }
  } catch {
    return null; // Sin conexión o sin respuesta: quedará solo el enlace de Google.
  }
  return targetFromLink(link);
}

export function mapLinks(place: string, target: string | null): MapLinks | null {
  const read = readPlace(place);
  if (!read || read === 'invalid') return null;
  const to = target && encodeURIComponent(target);
  const directions = `https://www.google.com/maps/dir/?api=1&destination=${to ?? encodeURIComponent('address' in read ? read.address : '')}`;
  return {
    google: 'link' in read ? read.link : directions,
    apple: to && `https://maps.apple.com/?daddr=${to}`,
    waze: to && `https://waze.com/ul?${PAIR.test(target) ? 'll' : 'q'}=${to}&navigate=yes`,
  };
}

/** Lleva al destino que se ha entendido, para comprobar que es el correcto. */
export const checkLink = (target: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(target)}`;

/** La dirección escrita, si no es un enlace. */
export function placeAddress(place: string): string | null {
  const read = readPlace(place);
  return read && read !== 'invalid' && 'address' in read ? read.address : null;
}
