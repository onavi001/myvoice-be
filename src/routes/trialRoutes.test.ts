// Probar antes de registrarse: generar una rutina sin cuenta, con límite diario por conexión y global.
import express from 'express';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.stubEnv('TRIAL_PER_IP_PER_DAY', '2');
vi.stubEnv('TRIAL_GLOBAL_PER_DAY', '3');

const generateRoutineDraft = vi.fn();
vi.mock('../services/routineAiService', () => ({
  generateRoutineDraft: (...args: unknown[]) => generateRoutineDraft(...args),
}));

const { default: TrialUsage } = await import('../models/TrialUsage');
const { default: trialRoutes } = await import('./trialRoutes');

let mongo: MongoMemoryServer;
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  // El límite depende del índice único (key, day): sin esperar a que exista, una carga lenta podía duplicar el contador.
  await TrialUsage.init();
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json());
  app.use('/api/trial', trialRoutes);
  server = app.listen(0);
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.close();
  await mongoose.disconnect();
  await mongo.stop();
  vi.unstubAllEnvs();
});

beforeEach(async () => {
  await TrialUsage.deleteMany({});
  generateRoutineDraft.mockReset();
  generateRoutineDraft.mockImplementation(async (input: { name: string; goal: string; userId: string }) => ({
    _id: new mongoose.Types.ObjectId().toString(),
    userId: input.userId,
    name: `${input.name} (${input.goal})`,
    days: [{ dayName: 'Día 1', exercises: [{ name: 'Sentadilla', sets: 3, reps: 10 }] }],
  }));
});

const generate = (ip: string, body: unknown = { goal: 'fuerza', level: 'intermedio', days: 3, equipment: 'gym' }) =>
  fetch(`${baseUrl}/api/trial/routine`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip },
    body: JSON.stringify(body),
  });

describe('POST /api/trial/routine', () => {
  it('genera una rutina sin sesión y no la asocia a nadie', async () => {
    const res = await generate('10.0.0.1');
    expect(res.status).toBe(200);
    const { data } = await res.json();
    expect(data.days).toHaveLength(1);
    expect(data.userId).toBeUndefined();
    expect(generateRoutineDraft).toHaveBeenCalledWith(
      expect.objectContaining({ goal: 'fuerza', level: 'intermedio', days: 3, equipment: 'gym' })
    );
  });

  it('no guarda la IP tal cual', async () => {
    await generate('10.0.0.9');
    const docs = await TrialUsage.find({}).lean();
    expect(docs.length).toBeGreaterThan(0);
    expect(JSON.stringify(docs)).not.toContain('10.0.0.9');
  });

  it('limita las pruebas por conexión y por día', async () => {
    expect((await generate('10.0.0.2')).status).toBe(200);
    expect((await generate('10.0.0.2')).status).toBe(200);
    const blocked = await generate('10.0.0.2');
    expect(blocked.status).toBe(429);
    const body = await blocked.json();
    expect(body.error).toBe('TRIAL_LIMIT_EXCEEDED');
    expect(body.message).toMatch(/Crea tu cuenta gratis/);
    // Otra conexión sigue pudiendo.
    expect((await generate('10.0.0.3')).status).toBe(200);
  });

  it('tiene un tope global por día', async () => {
    for (const ip of ['10.0.1.1', '10.0.1.2', '10.0.1.3']) expect((await generate(ip)).status).toBe(200);
    const res = await generate('10.0.1.4');
    expect(res.status).toBe(429);
    expect((await res.json()).error).toBe('TRIAL_UNAVAILABLE');
  });

  it('si la generación falla no gasta la prueba', async () => {
    generateRoutineDraft.mockRejectedValueOnce(new Error('groq caído'));
    generateRoutineDraft.mockRejectedValueOnce(new Error('groq caído'));
    expect((await generate('10.0.0.4')).status).toBe(500);
    expect((await generate('10.0.0.4')).status).toBe(500);
    expect((await generate('10.0.0.4')).status).toBe(200);
  });

  it('rechaza datos inválidos sin llamar a la IA ni gastar la prueba', async () => {
    const res = await generate('10.0.0.5', { goal: 'volar' });
    expect(res.status).toBe(400);
    expect(generateRoutineDraft).not.toHaveBeenCalled();
    expect(await TrialUsage.countDocuments({})).toBe(0);
  });
});

describe('POST /api/trial/routine con el plan de inicio', () => {
  const beginner = { goal: 'hipertrofia', level: 'principiante', days: 3, equipment: 'casa' };

  it('un principiante sin notas recibe el plan de inicio al instante, sin IA ni gastar pruebas', async () => {
    for (let i = 0; i < 4; i += 1) {
      const res = await generate('10.0.2.1', beginner);
      expect(res.status).toBe(200);
      const { data } = await res.json();
      expect(data.starterPlan).toBe(true);
      expect(data.userId).toBeUndefined();
      expect(data.days).toHaveLength(3);
      expect(data.days[0].dayName).toBe('Cuerpo completo A');
      expect(data.days[0].exercises[0].name).toBe('Sentadilla');
    }
    expect(generateRoutineDraft).not.toHaveBeenCalled();
    expect(await TrialUsage.countDocuments({})).toBe(0);
  });

  it('respeta el enfoque elegido', async () => {
    const res = await generate('10.0.2.2', { ...beginner, focus: 'pierna_gluteo' });
    const { data } = await res.json();
    expect(data.days[0].dayName).toBe('Pierna y glúteo A');
  });

  it('un enfoque que no existe es un error', async () => {
    expect((await generate('10.0.2.3', { ...beginner, focus: 'brazos' })).status).toBe(400);
  });

  it('con notas usa la IA', async () => {
    const res = await generate('10.0.2.4', { ...beginner, notes: 'Me duele la rodilla' });
    expect(res.status).toBe(200);
    expect(generateRoutineDraft).toHaveBeenCalledTimes(1);
    expect(await TrialUsage.countDocuments({})).toBeGreaterThan(0);
  });
});
