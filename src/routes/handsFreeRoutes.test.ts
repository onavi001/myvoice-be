// Medición del modo manos libres: la app manda conteos (nunca lo que dijo la persona) y el admin los ve por día.
import express from 'express';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import HandsFreeStat from '../models/HandsFreeStat';
import HandsFreeUser from '../models/HandsFreeUser';
import User from '../models/Users';
import { signSessionToken } from '../utils/sessionToken';
import adminRoutes from './adminRoutes';
import handsFreeRoutes from './handsFreeRoutes';

let mongo: MongoMemoryServer;
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([HandsFreeStat.syncIndexes(), HandsFreeUser.syncIndexes()]);
  const app = express();
  app.use(express.json());
  app.use('/api/admin', adminRoutes);
  app.use('/api/hands-free', handsFreeRoutes);
  server = app.listen(0);
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.close();
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await Promise.all([HandsFreeStat.deleteMany({}), HandsFreeUser.deleteMany({}), User.deleteMany({})]);
});

let seq = 0;
const createUser = async (role: 'user' | 'admin' = 'user') => {
  seq += 1;
  const user = await User.create({ username: `hf${seq}`, email: `hf${seq}@x.y`, password: 'x', role });
  return { id: user.id as string, token: signSessionToken(user) };
};
const send = (token: string, body: unknown) =>
  fetch(`${baseUrl}/api/hands-free/events`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
const report = async (token: string) => {
  const res = await fetch(`${baseUrl}/api/admin/hands-free`, { headers: { Authorization: `Bearer ${token}` } });
  return { status: res.status, data: res.status === 200 ? (await res.json()).data : null };
};

describe('POST /api/hands-free/events', () => {
  it('pide sesión', async () => {
    const res = await fetch(`${baseUrl}/api/hands-free/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'tipShown' }),
    });
    expect(res.status).toBe(401);
  });

  it('rechaza eventos inválidos', async () => {
    const { token } = await createUser();
    expect((await send(token, { type: 'nope' })).status).toBe(400);
    expect((await send(token, { type: 'start', source: 'otro' })).status).toBe(400);
    expect((await send(token, { type: 'end', commands: { done: -1 }, unrecognized: 0 })).status).toBe(400);
    expect((await send(token, { type: 'end', commands: { done: 10_000 }, unrecognized: 0 })).status).toBe(400);
    expect((await send(token, { type: 'end', commands: {}, unrecognized: 0, heard: 'hola' })).status).toBe(400);
  });

  it('suma los conteos del día y las personas que lo usan', async () => {
    const ana = await createUser();
    const beto = await createUser();
    expect((await send(ana.token, { type: 'tipShown' })).status).toBe(204);
    expect((await send(beto.token, { type: 'tipShown' })).status).toBe(204);
    expect((await send(ana.token, { type: 'start', source: 'tip' })).status).toBe(204);
    expect(
      (await send(ana.token, { type: 'end', commands: { done: 4, next: 1, moreTime: 2 }, unrecognized: 3 })).status
    ).toBe(204);
    await send(ana.token, { type: 'start', source: 'button' });
    await send(ana.token, { type: 'end', commands: { repeat: 1 }, unrecognized: 0, error: 'unavailable' });
    await send(beto.token, { type: 'start', source: 'button' });
    await send(beto.token, { type: 'end', commands: {}, unrecognized: 0, error: 'permission' });

    const admin = await createUser('admin');
    const { status, data } = await report(admin.token);
    expect(status).toBe(200);
    expect(data.days).toHaveLength(1);
    expect(data.days[0]).toMatchObject({
      tipShown: 2,
      sessions: 3,
      fromTip: 1,
      commands: { done: 4, next: 1, previous: 0, repeat: 1, moreTime: 2 },
      unrecognized: 3,
      permissionDenied: 1,
      unavailable: 1,
    });
    expect(data.days[0].date).toBe(new Date().toISOString().slice(0, 10));
    expect(data.users).toEqual({ total: 2, returning: 1, activeLast7Days: 2 });
  });
});

describe('GET /api/admin/hands-free', () => {
  it('solo el admin lo ve y valida los días', async () => {
    const user = await createUser();
    expect((await report(user.token)).status).toBe(403);
    const admin = await createUser('admin');
    const empty = await report(admin.token);
    expect(empty.data).toEqual({ days: [], users: { total: 0, returning: 0, activeLast7Days: 0 } });
    const bad = await fetch(`${baseUrl}/api/admin/hands-free?days=0`, {
      headers: { Authorization: `Bearer ${admin.token}` },
    });
    expect(bad.status).toBe(400);
  });
});
