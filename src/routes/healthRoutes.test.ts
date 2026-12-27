// Salud del servicio para el aviso automático: base de datos y modelos de Groq configurados.
import express from 'express';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../config')>()),
  GROQ_API_KEY: 'test-key',
}));

// connectDB real necesita MONGO_URI. Como él, espera la conexión que ya se está abriendo; abre la base en
// memoria solo cuando el test lo pide.
const waitForCurrentConnection = async () => {
  if (mongoose.connection.readyState === 2) await mongoose.connection.asPromise();
  return mongoose.connection.readyState === 1;
};
let connectImpl: () => Promise<boolean> = waitForCurrentConnection;
vi.mock('../utils/mongodb', () => ({ connectDB: () => connectImpl() }));

const { default: healthRoutes, resetHealthCache } = await import('./healthRoutes');
const { GROQ_TEXT_MODELS, GROQ_VISION_MODELS } = await import('../services/groqService');

let mongo: MongoMemoryServer;
let server: Server;
let baseUrl: string;
const realFetch = globalThis.fetch;
let groqModels: string[] | 'down' = [];

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  const app = express();
  app.use('/api/health', healthRoutes);
  server = app.listen(0);
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.close();
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(() => {
  resetHealthCache();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    if (!url.startsWith('https://api.groq.com/')) return realFetch(input, init);
    if (groqModels === 'down') return new Response('error', { status: 500 });
    return Response.json({ data: groqModels.map((id) => ({ id })) });
  });
});

afterEach(() => vi.restoreAllMocks());

const get = async () => {
  const res = await realFetch(`${baseUrl}/api/health`);
  return { status: res.status, body: await res.json() };
};

describe('GET /api/health', () => {
  it('200 si la base responde y hay modelos de texto y de visión disponibles', async () => {
    groqModels = [GROQ_TEXT_MODELS[1], ...GROQ_VISION_MODELS, 'otro/modelo'];
    const { status, body } = await get();
    expect(status).toBe(200);
    expect(body.data).toMatchObject({ ok: true, db: true, groq: { ok: true } });
    expect(body.data.groq.missing).toContain(GROQ_TEXT_MODELS[0]);
  });

  it('503 si Groq ya no ofrece ninguno de los modelos de texto (como en diciembre de 2026)', async () => {
    groqModels = ['llama-retirado'];
    const { status, body } = await get();
    expect(status).toBe(503);
    expect(body.data).toMatchObject({ ok: false, db: true, groq: { ok: false, text: 0 } });
  });

  it('503 si Groq no responde', async () => {
    groqModels = 'down';
    const { status, body } = await get();
    expect(status).toBe(503);
    expect(body.data.groq.ok).toBe(false);
  });

  it('guarda la consulta a Groq unos minutos: llamar seguido no la repite', async () => {
    groqModels = [...GROQ_TEXT_MODELS, ...GROQ_VISION_MODELS];
    await get();
    await get();
    const groqCalls = vi
      .mocked(globalThis.fetch)
      .mock.calls.filter(([u]) => String(u).startsWith('https://api.groq.com/'));
    expect(groqCalls).toHaveLength(1);
  });

  it('en un arranque en frío espera a que termine de conectar la base en vez de dar un falso fallo', async () => {
    groqModels = [...GROQ_TEXT_MODELS, ...GROQ_VISION_MODELS];
    await mongoose.disconnect();
    const connecting = mongoose.connect(mongo.getUri());
    try {
      const { status, body } = await get();
      expect(body.data.db).toBe(true);
      expect(status).toBe(200);
    } finally {
      await connecting;
    }
  });

  it('si al arrancar la conexión ni siquiera empezó, la abre y espera en vez de dar un falso fallo', async () => {
    groqModels = [...GROQ_TEXT_MODELS, ...GROQ_VISION_MODELS];
    await mongoose.disconnect();
    connectImpl = async () => {
      await mongoose.connect(mongo.getUri());
      return true;
    };
    try {
      const { status, body } = await get();
      expect(body.data.db).toBe(true);
      expect(status).toBe(200);

      await mongoose.disconnect();
      const errors = await realFetch(`${baseUrl}/api/health/client-errors`);
      expect(errors.status).toBe(200);
    } finally {
      connectImpl = waitForCurrentConnection;
      if (mongoose.connection.readyState !== 1) await mongoose.connect(mongo.getUri());
    }
  });

  it('db-audit: devuelve solo los tipos de problema y guarda el resultado unas horas', async () => {
    await mongoose.connection.db!.dropDatabase();
    const first = await realFetch(`${baseUrl}/api/health/db-audit`);
    expect(first.status).toBe(503);
    const body = (await first.json()).data;
    expect(body.ok).toBe(false);
    expect(body.issues[0]).toEqual({ type: 'missing_collection', collection: 'users' });
    expect(body.issues[0]).not.toHaveProperty('detail');

    // Aunque la base cambie, la respuesta guardada se mantiene: el endpoint público no puede usarse para cargarla.
    await mongoose.connection.db!.createCollection('users');
    const second = (await (await realFetch(`${baseUrl}/api/health/db-audit`)).json()).data;
    expect(second.checkedAt).toBe(body.checkedAt);
  });

  it('503 si la base de datos no está conectada', async () => {
    groqModels = [...GROQ_TEXT_MODELS, ...GROQ_VISION_MODELS];
    await mongoose.disconnect();
    try {
      const { status, body } = await get();
      expect(status).toBe(503);
      expect(body.data).toMatchObject({ ok: false, db: false });
    } finally {
      await mongoose.connect(mongo.getUri());
    }
  });
});
