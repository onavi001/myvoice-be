/**
 * Fechas en el día del usuario. El servidor corre en UTC (Vercel); la app manda su `getTimezoneOffset()` (minutos,
 * positivo al oeste de UTC: 360 en México) y con él se calculan sus días. Sin desfase válido se usa el del servidor.
 */

const DAY_MS = 86_400_000;

/** Desfases reales: de UTC+14 (-840) a UTC-12 (720). Acepta número o el texto de un parámetro de la URL. */
export function parseTimezoneOffset(value: unknown): number | undefined {
  const parsed = typeof value === 'string' && /^-?\d+$/.test(value) ? Number(value) : value;
  return typeof parsed === 'number' && Number.isInteger(parsed) && parsed >= -840 && parsed <= 720 ? parsed : undefined;
}

const offsetMs = (date: Date, timezoneOffset?: number) => (timezoneOffset ?? date.getTimezoneOffset()) * 60_000;

/** La fecha y hora que ve el usuario, en los campos UTC del resultado. */
const toLocalWallClock = (date: Date, timezoneOffset?: number) =>
  new Date(date.getTime() - offsetMs(date, timezoneOffset));

/** "AAAA-MM-DD" del día del usuario. */
export function localDateKey(date: Date, timezoneOffset?: number): string {
  return toLocalWallClock(date, timezoneOffset).toISOString().slice(0, 10);
}

/** Lunes a las 00:00 de la semana del usuario. */
export function startOfLocalWeek(now: Date, timezoneOffset?: number): Date {
  const local = toLocalWallClock(now, timezoneOffset);
  const sinceMonday = (local.getUTCDay() + 6) % 7;
  const mondayMs = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - sinceMonday);
  return new Date(mondayMs + offsetMs(now, timezoneOffset));
}

/** Días de calendario del usuario entre dos fechas: lo de anoche es 1 aunque no hayan pasado 24 horas. */
export function localDaysBetween(earlier: Date, later: Date, timezoneOffset?: number): number {
  const dayNumber = (date: Date) => Math.floor(toLocalWallClock(date, timezoneOffset).getTime() / DAY_MS);
  return dayNumber(later) - dayNumber(earlier);
}

/** Inicio (00:00) y fin (23:59:59.999) del día del usuario, y su día de la semana (0 domingo). */
export function localDayBounds(now: Date, timezoneOffset?: number): { start: Date; end: Date; weekday: number } {
  const local = toLocalWallClock(now, timezoneOffset);
  const startMs =
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) + offsetMs(now, timezoneOffset);
  return { start: new Date(startMs), end: new Date(startMs + DAY_MS - 1), weekday: local.getUTCDay() };
}
