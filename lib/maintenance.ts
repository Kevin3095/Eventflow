// Tareas periódicas mientras la aplicación está en marcha: correos que quedaron pendientes y datos caducados.
import { getPool } from './db';
import { sendPending } from './mail';

const store = globalThis as unknown as { eventflowTimers?: NodeJS.Timeout[] };

export const purge = () => getPool().query('select private.purge_old_data()')
  .then(() => {}, (error) => console.error('Error al borrar datos caducados:', (error as Error).message));

export function startMaintenance() {
  store.eventflowTimers?.forEach(clearInterval);
  store.eventflowTimers = [setInterval(sendPending, 60_000), setInterval(purge, 60 * 60_000)];
  store.eventflowTimers.forEach((timer) => timer.unref());
  void sendPending();
  void purge();
}
