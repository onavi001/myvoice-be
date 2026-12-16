// Registros de progreso: editar solo algunos campos y ids mal formados.
import express from 'express';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import Progress from '../models/Progress';
import User from '../models/Users';
import { signSessionToken } from '../utils/sessionToken';
import progressRoutes from './progressRoutes';

let mongo: MongoMemoryServer;
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  const app = express();
  app.use(express.json());
  app.use('/api/progress', progressRoutes);
  server = app.listen(0);
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.close();
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Progress.deleteMany({})]);
});

const createUser = async (name: string) =>
  User.create({ username: name, email: `${name}@x.y`, password: await bcrypt.hash('secreta', 4), role: 'user' });

const request = (method: string, path: string, token: string, body?: unknown) =>
  fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const id = () => new mongoose.Types.ObjectId();

const createEntry = (userId: mongoose.Types.ObjectId) =>
  Progress.create({
    userId,
    routineId: id(),
    routineName: 'Fuerza',
    dayId: id(),
    dayName: 'Lunes',
    exerciseId: id(),
    exerciseName: 'Press banca',
    sets: 4,
    reps: 8,
    repsUnit: 'seconds',
    weightUnit: 'lb',
    weight: 60,
    notes: 'Buena técnica',
    completed: true,
    date: new Date('2026-12-01T10:00:00Z'),
  });

describe('PUT /api/progress/:id', () => {
  it('cambia solo los campos enviados y conserva el resto', async () => {
    const user = await createUser('ana');
    const entry = await createEntry(user._id);

    const res = await request('PUT', `/api/progress/${entry.id}`, signSessionToken(user), { sets: 5 });

    expect(res.status).toBe(200);
    const saved = await Progress.findById(entry.id).lean();
    expect(saved).toMatchObject({
      sets: 5,
      reps: 8,
      repsUnit: 'seconds',
      weightUnit: 'lb',
      weight: 60,
      notes: 'Buena técnica',
      completed: true,
    });
  });

  it('no edita el registro de otro usuario', async () => {
    const ana = await createUser('ana');
    const bea = await createUser('bea');
    const entry = await createEntry(ana._id);

    const res = await request('PUT', `/api/progress/${entry.id}`, signSessionToken(bea), { sets: 1 });

    expect(res.status).toBe(404);
    expect((await Progress.findById(entry.id).lean())?.sets).toBe(4);
  });
});

describe('ids y fechas mal formados', () => {
  const body = (overrides: Record<string, unknown> = {}) => ({
    routineId: id().toString(),
    routineName: 'Fuerza',
    dayId: id().toString(),
    dayName: 'Lunes',
    exerciseId: id().toString(),
    exerciseName: 'Press banca',
    sets: 4,
    reps: 8,
    ...overrides,
  });

  it('PUT y DELETE con un id que no es de Mongo responden 400, no 500', async () => {
    const token = signSessionToken(await createUser('ana'));
    expect((await request('PUT', '/api/progress/abc', token, { sets: 5 })).status).toBe(400);
    expect((await request('DELETE', '/api/progress/abc', token)).status).toBe(400);
  });

  it.each([
    ['routineId', { routineId: 'abc' }],
    ['dayId', { dayId: 'tmp-1' }],
    ['exerciseId', { exerciseId: '123' }],
    ['date', { date: 'mañana' }],
  ])('POST con %s inválido responde 400 sin crear nada', async (_field, overrides) => {
    const token = signSessionToken(await createUser('ana'));
    const res = await request('POST', '/api/progress', token, body(overrides));
    expect(res.status).toBe(400);
    expect(await Progress.countDocuments()).toBe(0);
  });

  it('POST con datos válidos sigue creando el registro', async () => {
    const token = signSessionToken(await createUser('ana'));
    const res = await request('POST', '/api/progress', token, body({ date: '2026-12-01T10:00:00.000Z' }));
    expect(res.status).toBe(201);
    expect(await Progress.countDocuments()).toBe(1);
  });

  it('rechaza fechas futuras, con margen para zonas horarias y relojes adelantados', async () => {
    const token = signSessionToken(await createUser('ana'));
    const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();

    const future = await request('POST', '/api/progress', token, body({ date: inHours(72) }));
    expect(future.status).toBe(400);
    expect(await Progress.countDocuments()).toBe(0);

    // Hoy en UTC+14, o un reloj algo adelantado: se acepta.
    const created = await request('POST', '/api/progress', token, body({ date: inHours(20) }));
    expect(created.status).toBe(201);

    const { data } = (await created.json()) as { data: { _id: string } };
    expect((await request('PUT', `/api/progress/${data._id}`, token, { date: inHours(72) })).status).toBe(400);
    expect((await request('PUT', `/api/progress/${data._id}`, token, { date: inHours(-24) })).status).toBe(200);
  });

  it('GET con filtros inválidos responde 400', async () => {
    const token = signSessionToken(await createUser('ana'));
    expect((await request('GET', '/api/progress?routineId=abc', token)).status).toBe(400);
    expect((await request('GET', '/api/progress?startDate=ayer&endDate=hoy', token)).status).toBe(400);
  });
});
