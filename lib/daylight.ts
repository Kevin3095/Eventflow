// Luz del mapa: la que hay ahora en Madrid, sin servicios externos.
export const LIGHTS = ['dia', 'tarde', 'noche'] as const;
export type Light = (typeof LIGHTS)[number];

const LATITUDE = 40.42, LONGITUDE = -3.7, RAD = Math.PI / 180;

/** Salida y puesta del sol en Madrid ese día, en minutos desde la medianoche UTC. Aproximación de la NOAA: falla un par de minutos como mucho. */
export function sunTimes(now: Date): { up: number; down: number } {
  const day = Math.floor((now.getTime() - Date.UTC(now.getUTCFullYear(), 0, 1)) / 864e5);
  const g = (2 * Math.PI / 365) * day;
  const equation = 229.18 * (.000075 + .001868 * Math.cos(g) - .032077 * Math.sin(g) - .014615 * Math.cos(2 * g) - .040849 * Math.sin(2 * g));
  const tilt = .006918 - .399912 * Math.cos(g) + .070257 * Math.sin(g) - .006758 * Math.cos(2 * g) + .000907 * Math.sin(2 * g);
  const half = Math.acos(Math.cos(90.833 * RAD) / (Math.cos(LATITUDE * RAD) * Math.cos(tilt)) - Math.tan(LATITUDE * RAD) * Math.tan(tilt)) / RAD;
  const noon = 720 - 4 * LONGITUDE - equation;
  return { up: noon - 4 * half, down: noon + 4 * half };
}

/** El atardecer va de una hora antes de ponerse el sol a media hora después. El amanecer usa la misma luz. */
export function lightAt(now: Date): Light {
  const { up, down } = sunTimes(now);
  const minute = now.getUTCHours() * 60 + now.getUTCMinutes();
  if (minute < up - 30 || minute > down + 30) return 'noche';
  return minute < up + 45 || minute > down - 60 ? 'tarde' : 'dia';
}
