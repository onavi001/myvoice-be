/**
 * Búsquedas que cada cuenta puede mandar a YouTube al día. La cuota de la API (10.000 unidades, 100 por búsqueda)
 * es de toda la app: sin límite, una sola cuenta podía dejar sin videos a las demás. Las búsquedas que salen de la
 * caché no cuentan.
 *
 * El contador vive en la memoria de la instancia (como los demás límites): frena el abuso, no es un tope exacto.
 */
export const YOUTUBE_SEARCHES_PER_DAY = 25;

let currentDay = '';
const searchesByUser = new Map<string, number>();

/** Cuenta una búsqueda en YouTube para `userId`; devuelve false si ya llegó al límite de hoy (UTC). */
export function takeYoutubeSearch(userId: string, now = new Date()): boolean {
  const day = now.toISOString().slice(0, 10);
  if (day !== currentDay) {
    currentDay = day;
    searchesByUser.clear();
  }
  const used = searchesByUser.get(userId) ?? 0;
  if (used >= YOUTUBE_SEARCHES_PER_DAY) return false;
  searchesByUser.set(userId, used + 1);
  return true;
}
