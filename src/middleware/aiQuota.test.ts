import express from 'express';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import AiUsage from '../models/AiUsage';
import User from '../models/Users';
import { requireAiQuota } from './aiQuota';

let mongo: MongoMemoryServer;
let server: Server;
let baseUrl: string;
let userId = '';
let failNext = false;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await AiUsage.syncIndexes();

  const app = express();
  app.use((req, _res, next) => {
    req.userId = req.header('x-user') || undefined;
    next();
  });
  // Una generación lenta: la app deja de esperar antes de que termine.
  app.post('/slow', requireAiQuota('aiImport'), (_req, res) => {
    setTimeout(() => {
      if (!res.writableEnded) res.status(200).json({ message: 'tarde' });
    }, 400);
  });
  app.post('/import', requireAiQuota('aiImport'), (_req, res) => {
    if (failNext) return res.status(500).json({ message: 'IA caída' });
    return res.status(200).json({ message: 'ok' });
  });
  // Una ruta que al final no usó la IA (plan de inicio) y devuelve la unidad.
  app.post('/free', requireAiQuota('aiImport'), (_req, res) => {
    (res.locals.refundAiQuota as (() => void) | undefined)?.();
    return res.status(200).json({ message: 'sin IA' });
  });
  server = app.listen(0);
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.close();
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await AiUsage.deleteMany({});
  await User.deleteMany({});
  failNext = false;
  userId = (await User.create({ username: 'u', email: 'u@u.u', password: 'x', role: 'user' })).id;
});

const call = (asUser = userId) => fetch(`${baseUrl}/import`, { method: 'POST', headers: { 'x-user': asUser } });
const used = async () => (await AiUsage.findOne({ userId }).lean())?.counts.aiImport ?? 0;

describe('requireAiQuota', () => {
  it('deja pasar hasta el límite y luego responde 429 con el mensaje de la app', async () => {
    for (let i = 0; i < 3; i += 1) expect((await call()).status).toBe(200);
    const blocked = await call();
    expect(blocked.status).toBe(429);
    expect(await blocked.json()).toEqual({
      message:
        'Límite mensual gratis alcanzado para importar rutinas con IA (3/mes). My Voice Pro próximamente sin límites ni anuncios.',
      data: null,
      error: 'AI_QUOTA_EXCEEDED',
    });
  });

  it('no cuenta las generaciones que fallan', async () => {
    failNext = true;
    expect((await call()).status).toBe(500);
    await new Promise((r) => setTimeout(r, 50)); // el refund corre al terminar la respuesta
    expect(await used()).toBe(0);
  });

  it('devuelve la unidad si la app corta la conexión antes de recibir la respuesta', async () => {
    const controller = new AbortController();
    const pending = fetch(`${baseUrl}/slow`, {
      method: 'POST',
      headers: { 'x-user': userId },
      signal: controller.signal,
    }).catch(() => null);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(await used()).toBe(1);

    controller.abort();
    await pending;
    await new Promise((resolve) => setTimeout(resolve, 600));

    expect(await used()).toBe(0);
  });

  it('los admins no tienen límite ni generan registros', async () => {
    const adminId = (await User.create({ username: 'a', email: 'a@a.a', password: 'x', role: 'admin' })).id;
    for (let i = 0; i < 5; i += 1) expect((await call(adminId)).status).toBe(200);
    expect(await AiUsage.countDocuments({ userId: adminId })).toBe(0);
  });

  it('sin usuario responde 401', async () => {
    expect((await fetch(`${baseUrl}/import`, { method: 'POST' })).status).toBe(401);
  });

  it('si la ruta no usó la IA puede devolver la unidad aunque responda bien', async () => {
    const res = await fetch(`${baseUrl}/free`, { method: 'POST', headers: { 'x-user': userId } });
    expect(res.status).toBe(200);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(await used()).toBe(0);
  });
});
