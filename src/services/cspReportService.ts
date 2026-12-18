import CspReport, { CSP_REPORT_MAX_GROUPS } from '../models/CspReport';
import { isDuplicateKeyError } from '../models/pendingRequestIndexes';

/** Informes por petición: los navegadores los agrupan, pero nadie necesita mandar cientos de golpe. */
const MAX_REPORTS_PER_REQUEST = 20;

export type CspViolation = { directive: string; blocked: string; page: string };

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

/** Solo el origen: la URL completa puede llevar parámetros con datos del usuario. */
function normalizeBlocked(raw: string): string {
  if (!raw) return 'unknown';
  try {
    const url = new URL(raw);
    if (url.protocol === 'http:' || url.protocol === 'https:' || url.protocol === 'wss:') return url.origin;
    return url.protocol.replace(':', '').slice(0, 40);
  } catch {
    // inline, eval, wasm-eval, trusted-types-policy…
    return (
      raw
        .toLowerCase()
        .replace(/[^a-z-]/g, '')
        .slice(0, 40) || 'unknown'
    );
  }
}

/** Ruta sin parámetros; los segmentos que parecen ids o tokens pasan a :id para agrupar. */
function normalizePage(raw: string): string {
  let pathname = '/';
  try {
    pathname = new URL(raw).pathname;
  } catch {
    return '/';
  }
  const segments = pathname
    .split('/')
    .map((segment) =>
      /^[0-9a-f]{16,}$/i.test(segment) || /^\d{4,}$/.test(segment) || segment.length > 30 ? ':id' : segment
    );
  return segments.join('/').slice(0, 200) || '/';
}

function toViolation(directive: unknown, blocked: unknown, page: unknown): CspViolation | null {
  const name = text(directive).split(/\s+/)[0].toLowerCase();
  if (!/^[a-z-]{2,40}$/.test(name)) return null;
  return { directive: name, blocked: normalizeBlocked(text(blocked)), page: normalizePage(text(page)) };
}

/**
 * Lee los dos formatos que mandan los navegadores: `report-uri` ({"csp-report": {...}}) y la Reporting API
 * ([{type: "csp-violation", body: {...}}]). Lo que no sea un informe válido se ignora.
 */
export function parseCspReports(body: unknown): CspViolation[] {
  if (Array.isArray(body)) {
    return body
      .slice(0, MAX_REPORTS_PER_REQUEST)
      .filter((entry) => entry && typeof entry === 'object' && entry.type === 'csp-violation')
      .map((entry) => {
        const b = (entry.body ?? {}) as Record<string, unknown>;
        return toViolation(b.effectiveDirective, b.blockedURL, b.documentURL);
      })
      .filter((v): v is CspViolation => v !== null);
  }
  if (body && typeof body === 'object' && 'csp-report' in body) {
    const r = (body as Record<string, unknown>)['csp-report'];
    if (!r || typeof r !== 'object') return [];
    const report = r as Record<string, unknown>;
    const violation = toViolation(
      report['effective-directive'] || report['violated-directive'],
      report['blocked-uri'],
      report['document-uri']
    );
    return violation ? [violation] : [];
  }
  return [];
}

async function recordOne({ directive, blocked, page }: CspViolation): Promise<void> {
  const key = `${directive}|${blocked}|${page}`;
  const now = new Date();
  const bumped = await CspReport.updateOne({ key }, { $inc: { count: 1 }, $set: { lastSeen: now } });
  if (bumped.matchedCount > 0) return;
  if ((await CspReport.countDocuments()) >= CSP_REPORT_MAX_GROUPS) return;
  try {
    await CspReport.create({ key, directive, blocked, page, count: 1, firstSeen: now, lastSeen: now });
  } catch (error) {
    // Otro informe igual lo creó a la vez.
    if (!isDuplicateKeyError(error)) throw error;
    await CspReport.updateOne({ key }, { $inc: { count: 1 }, $set: { lastSeen: now } });
  }
}

/** Guarda los informes. Nunca falla hacia fuera: un informe perdido no importa. */
export async function recordCspReports(body: unknown): Promise<void> {
  for (const violation of parseCspReports(body)) {
    try {
      await recordOne(violation);
    } catch (error) {
      console.error('[csp-report] No se pudo guardar el informe:', error);
      return;
    }
  }
}
