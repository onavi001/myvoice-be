// Reto de 30 días: cada usuario se apunta, lo reinicia o lo deja; el progreso lo calcula la app con su historial.
import express from 'express';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import ChallengeEnrollment from '../models/ChallengeEnrollment';
import User from '../models/Users';
import { signSessionToken } from '../utils/sessionToken';
import challengeRoutes from './challengeRoutes';

let mongo: MongoMemoryServer;
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await ChallengeEnrollment.init();
  const app = express();
  app.use(express.json());
  app.use('/api/challenge', challengeRoutes);
  server = app.listen(0);
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.close();
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await Promise.all([ChallengeEnrollment.deleteMany({}), User.deleteMany({})]);
});

let seq = 0;
const createToken = async () => {
  seq += 1;
  const user = await User.create({ username: `u${seq}`, email: `u${seq}@x.y`, password: 'x', role: 'user' });
  return signSessionToken(user);
};

const call = (method: string, path: string, token?: string) =>
  fetch(`${baseUrl}/api/challenge${path}`, {
    method,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

describe('/api/challenge', () => {
  it('sin apuntarse devuelve null', async () => {
    const res = await call('GET', '', await createToken());
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual({ challenge: null });
  });

  it('al apuntarse guarda la fecha de inicio y devuelve la duración y la meta', async () => {
    const token = await createToken();
    const before = Date.now();

    const res = await call('POST', '/start', token);
    expect(res.status).toBe(200);
    const { challenge } = (await res.json()).data;
    expect(challenge).toMatchObject({ days: 30, goal: 12 });
    expect(new Date(challenge.startedAt).getTime()).toBeGreaterThanOrEqual(before - 1000);

    const again = await (await call('GET', '', token)).json();
    expect(again.data.challenge.startedAt).toBe(challenge.startedAt);
  });

  it('volver a empezar reinicia la fecha sin duplicar', async () => {
    const token = await createToken();
    await call('POST', '/start', token);
    await ChallengeEnrollment.updateMany({}, { $set: { startedAt: new Date('2026-11-01T10:00:00Z') } });

    const res = await call('POST', '/start', token);
    const { challenge } = (await res.json()).data;

    expect(new Date(challenge.startedAt).getTime()).toBeGreaterThan(new Date('2026-12-01').getTime());
    expect(await ChallengeEnrollment.countDocuments()).toBe(1);
  });

  it('dejar el reto lo borra; cada usuario ve solo el suyo', async () => {
    const ana = await createToken();
    const leo = await createToken();
    await call('POST', '/start', ana);
    await call('POST', '/start', leo);

    expect((await call('DELETE', '', ana)).status).toBe(200);

    expect((await (await call('GET', '', ana)).json()).data.challenge).toBeNull();
    expect((await (await call('GET', '', leo)).json()).data.challenge).not.toBeNull();
    expect((await call('DELETE', '', ana)).status).toBe(200);
  });

  it('pide sesión', async () => {
    expect((await call('GET', '')).status).toBe(401);
    expect((await call('POST', '/start')).status).toBe(401);
  });
});
