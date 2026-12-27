// Uso de la IA: el admin ve el detalle por día y modelo; el aviso automático solo ve si hoy la IA responde.
import express from 'express';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import AiCallStat from '../models/AiCallStat';
import User from '../models/Users';
import { recordAiRequest, recordModelCall } from '../services/aiCallStatsService';
import { signSessionToken } from '../utils/sessionToken';
import adminRoutes from './adminRoutes';
import healthRoutes from './healthRoutes';

let mongo: MongoMemoryServer;
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await AiCallStat.syncIndexes();
  const app = express();
  app.use(express.json());
  app.use('/api/admin', adminRoutes);
  app.use('/api/health', healthRoutes);
  server = app.listen(0);
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.close();
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await Promise.all([AiCallStat.deleteMany({}), User.deleteMany({})]);
});

let seq = 0;
const createUser = async (role: 'user' | 'admin') => {
  seq += 1;
  const user = await User.create({ username: `ai${seq}`, email: `ai${seq}@x.y`, password: 'x', role });
  return signSessionToken(user);
};
const authed = (route: string, token: string) =>
  fetch(`${baseUrl}${route}`, { headers: { Authorization: `Bearer ${token}` } });

describe('GET /api/admin/ai-usage', () => {
  it('solo el admin ve el uso por día y modelo', async () => {
    await recordModelCall(
      'openai/gpt-oss-120b',
      'ok',
      new Headers({ 'x-ratelimit-limit-requests': '100', 'x-ratelimit-remaining-requests': '61' })
    );
    await recordAiRequest('text', true);

    expect((await authed('/api/admin/ai-usage', await createUser('user'))).status).toBe(403);

    const res = await authed('/api/admin/ai-usage', await createUser('admin'));
    expect(res.status).toBe(200);
    const { data } = await res.json();
    expect(data.days).toHaveLength(1);
    expect(data.days[0].requests.text).toEqual({ calls: 1, ok: 1, failed: 0 });
    expect(data.days[0].models[0]).toMatchObject({
      model: 'openai/gpt-oss-120b',
      calls: 1,
      ok: 1,
      limitRequests: 100,
      remainingRequests: 61,
    });
    expect(data.alert).toEqual({ minUnanswered: 5, unansweredRatio: 0.2 });
  });

  it('rechaza un número de días inválido', async () => {
    const admin = await createUser('admin');
    expect((await authed('/api/admin/ai-usage?days=0', admin)).status).toBe(400);
    expect((await authed('/api/admin/ai-usage?days=abc', admin)).status).toBe(400);
    expect((await authed('/api/admin/ai-usage?days=91', admin)).status).toBe(400);
    expect((await authed('/api/admin/ai-usage?days=30', admin)).status).toBe(200);
  });
});

describe('GET /api/health/ai', () => {
  it('200 mientras la IA responde; 503 cuando muchas peticiones de hoy se quedan sin respuesta', async () => {
    await recordAiRequest('text', true);
    let res = await fetch(`${baseUrl}/api/health/ai`);
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual({ ok: true, requests: 1, unanswered: 0 });

    for (let i = 0; i < 5; i += 1) await recordAiRequest('vision', false);
    res = await fetch(`${baseUrl}/api/health/ai`);
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.message).toBe('La IA no responde');
    // Solo conteos: nada de modelos ni cupos en un endpoint público.
    expect(body.data).toEqual({ ok: false, requests: 6, unanswered: 5 });
  });
});

describe('GET /api/health/ai-quota', () => {
  it('200 por debajo del 70 % del cupo diario; 503 al llegar', async () => {
    const { GROQ_CHAT_MODELS, GROQ_TEXT_MODELS, GROQ_VISION_MODELS } = await import('../services/groqService');
    const models = [...new Set([...GROQ_TEXT_MODELS, ...GROQ_VISION_MODELS, ...GROQ_CHAT_MODELS])];
    const quota = (remaining: number) =>
      new Headers({ 'x-ratelimit-limit-requests': '100', 'x-ratelimit-remaining-requests': String(remaining) });

    let res = await fetch(`${baseUrl}/api/health/ai-quota`);
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual({ ok: true, usedPercent: null });

    for (const model of models) await recordModelCall(model, 'ok', quota(20));
    res = await fetch(`${baseUrl}/api/health/ai-quota`);
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.message).toBe('Cupo diario de IA casi agotado');
    expect(body.data).toEqual({ ok: false, usedPercent: 80 });
  });
});
