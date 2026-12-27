/**
 * Opciones de conexión. Fuera de este ordenador solo se acepta una conexión cifrada con un servidor
 * comprobado: `ca` es el certificado de Supabase, en base64. Sin él no se conecta.
 */
export function connection(url, ca) {
  const { hostname } = new URL(url);
  if (['localhost', '127.0.0.1', '[::1]'].includes(hostname)) return { connectionString: url };
  if (!ca) throw new Error('Falta DATABASE_CA: sin el certificado no se puede comprobar el servidor de la base de datos.');
  const clean = new URL(url);
  clean.search = ''; // Un «sslmode» en la dirección anularía la comprobación.
  return { connectionString: clean.href, ssl: { ca: Buffer.from(ca, 'base64').toString(), rejectUnauthorized: true, servername: hostname } };
}
