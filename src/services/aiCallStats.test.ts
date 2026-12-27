// Contador de uso de la IA: cada llamada a Groq queda registrada por día y modelo, con el cupo que Groq dice que
// queda, y cada petición sin respuesta de ningún modelo (la app usó su respaldo).
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../config')>()),
  GROQ_API_KEY: 'test-key',
}));

import AiCallStat from '../models/AiCallStat';
import { GROQ_TEXT_MODELS, GROQ_VISION_MODELS, requestGroqJson, requestGroqJsonWithVision } from './groqService';
import { getAiHealth, getAiQuotaHealth, getAiUsageReport } from './aiCallStatsService';

let mongo: MongoMemoryServer;
let answer: (model: string) => Response;

const ok = (content: string, remaining = '87') =>
  new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
    status: 200,
    headers: { 'x-ratelimit-limit-requests': '100', 'x-ratelimit-remaining-requests': remaining },
  });
const limited = () =>
  new Response(JSON.stringify({ error: { code: 'rate_limit_exceeded' } }), {
    status: 429,
    headers: { 'x-ratelimit-limit-requests': '100', 'x-ratelimit-remaining-requests': '0' },
  });
const gone = () => new Response('{}', { status: 404 });

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await AiCallStat.syncIndexes();
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await AiCallStat.deleteMany({});
  vi.restoreAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    const { model } = JSON.parse(String(init?.body)) as { model: string };
    return answer(model);
  });
});

const today = () => new Date().toISOString().slice(0, 10);

describe('contador de uso de la IA', () => {
  it('cuenta cada llamada por modelo y guarda el cupo que queda', async () => {
    const [first, second] = GROQ_TEXT_MODELS;
    answer = (model) => (model === first ? limited() : ok('{"ok":true}', '42'));
    expect(await requestGroqJson('rutina')).toBe('{"ok":true}');
    expect(await requestGroqJson('rutina')).toBe('{"ok":true}');

    const report = await getAiUsageReport(7);
    const day = report.days.find((d) => d.date === today());
    expect(day?.requests.text).toEqual({ calls: 2, ok: 2, failed: 0 });
    const byModel = Object.fromEntries((day?.models ?? []).map((m) => [m.model, m]));
    expect(byModel[first]).toMatchObject({ calls: 2, ok: 0, rateLimited: 2, limitRequests: 100, remainingRequests: 0 });
    expect(byModel[second]).toMatchObject({
      calls: 2,
      ok: 2,
      rateLimited: 0,
      limitRequests: 100,
      remainingRequests: 42,
    });
  });

  it('cuenta las peticiones que se quedaron sin respuesta de ningún modelo', async () => {
    answer = () => gone();
    await expect(requestGroqJson('rutina')).rejects.toThrow('404');
    expect(await requestGroqJsonWithVision('foto', ['data:image/png;base64,AAAA'])).toBeNull();

    const day = (await getAiUsageReport(7)).days.find((d) => d.date === today());
    expect(day?.requests.text).toEqual({ calls: 1, ok: 0, failed: 1 });
    expect(day?.requests.vision).toEqual({ calls: 1, ok: 0, failed: 1 });
    const notFound = day?.models.find((m) => m.model === GROQ_VISION_MODELS[0]);
    expect(notFound?.notFound).toBeGreaterThanOrEqual(1);
  });

  it('un tiempo de espera agotado cuenta como fallo del modelo', async () => {
    vi.mocked(fetch).mockRejectedValue(new DOMException('aborted', 'AbortError'));
    await expect(requestGroqJson('rutina')).rejects.toThrow();
    const day = (await getAiUsageReport(7)).days.find((d) => d.date === today());
    expect(day?.models.find((m) => m.model === GROQ_TEXT_MODELS[0])?.failed).toBeGreaterThanOrEqual(1);
    expect(day?.requests.text.failed).toBe(1);
  });

  it('el aviso salta cuando muchas peticiones de hoy se quedan sin respuesta', async () => {
    answer = () => ok('{"ok":true}');
    for (let i = 0; i < 6; i += 1) await requestGroqJson('rutina');
    expect(await getAiHealth()).toMatchObject({ ok: true, requests: 6, unanswered: 0 });

    answer = () => gone();
    for (let i = 0; i < 4; i += 1) await requestGroqJson('rutina').catch(() => null);
    // 4 de 10: todavía por debajo del mínimo de 5 sin respuesta.
    expect((await getAiHealth()).ok).toBe(true);
    await requestGroqJson('rutina').catch(() => null);
    expect(await getAiHealth()).toMatchObject({ ok: false, requests: 11, unanswered: 5 });
  });

  it('el informe trae un día por fecha, del más reciente al más viejo', async () => {
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const day = new Date(Date.UTC(yesterday.getUTCFullYear(), yesterday.getUTCMonth(), yesterday.getUTCDate()));
    await AiCallStat.create({ day, scope: 'request', name: 'text', calls: 3, ok: 3 });
    answer = () => ok('x');
    await requestGroqJson('rutina');
    const report = await getAiUsageReport(7);
    expect(report.days.map((d) => d.date)).toEqual([today(), day.toISOString().slice(0, 10)]);
    expect(report.days[1].requests.text).toEqual({ calls: 3, ok: 3, failed: 0 });
    expect(report.days[1].requests.vision).toEqual({ calls: 0, ok: 0, failed: 0 });
  });
});

describe('aviso preventivo del cupo diario', () => {
  const models = ['grande', 'pequeno', 'qwen'];
  const quota = (remaining: number, limit = 100) =>
    new Headers({ 'x-ratelimit-limit-requests': String(limit), 'x-ratelimit-remaining-requests': String(remaining) });

  it('sin datos de cupo hoy no avisa', async () => {
    expect(await getAiQuotaHealth(models)).toEqual({ ok: true, usedPercent: null });
  });

  it('un modelo que no se usó hoy cuenta con su cupo completo', async () => {
    const { recordModelCall } = await import('./aiCallStatsService');
    // grande gastó 90 de 100; pequeño y qwen no se usaron: 90 de 300 = 30 %.
    await recordModelCall('grande', 'ok', quota(10));
    expect(await getAiQuotaHealth(models)).toEqual({ ok: true, usedPercent: 30 });
  });

  it('avisa al llegar al 70 % del cupo de todos los modelos', async () => {
    const { recordModelCall } = await import('./aiCallStatsService');
    await recordModelCall('grande', 'rateLimited', quota(0));
    await recordModelCall('pequeno', 'ok', quota(31));
    // 100 + 69 de 300 = 56 %.
    expect(await getAiQuotaHealth(models)).toEqual({ ok: true, usedPercent: 56 });
    await recordModelCall('qwen', 'ok', quota(59));
    // 100 + 69 + 41 = 210 de 300 = 70 %.
    expect(await getAiQuotaHealth(models)).toEqual({ ok: false, usedPercent: 70 });
  });

  it('con el plan de pago (cupo grande) el porcentaje es mínimo', async () => {
    const { recordModelCall } = await import('./aiCallStatsService');
    await recordModelCall('grande', 'ok', quota(499_000, 500_000));
    expect(await getAiQuotaHealth(models)).toEqual({ ok: true, usedPercent: 0 });
  });

  it('los modelos que ya no están configurados no cuentan', async () => {
    const { recordModelCall } = await import('./aiCallStatsService');
    await recordModelCall('viejo', 'rateLimited', quota(0));
    expect(await getAiQuotaHealth(models)).toEqual({ ok: true, usedPercent: null });
  });
});
