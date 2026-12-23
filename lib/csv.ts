/**
 * Celda de un CSV. Los textos que empiezan como una fórmula llevan un apóstrofo delante:
 * cualquiera puede inscribirse, y Excel ejecutaría un nombre como «=HYPERLINK(...)».
 */
export function csvCell(value: string): string {
  const safe = /^\s*[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[";\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}
