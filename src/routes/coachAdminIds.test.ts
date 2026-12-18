// Rutas de coach, cliente y admin: un id mal formado es un error del cliente (400), no del servidor (500).
import express from 'express';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import Routine from '../models/Routine';
import User from '../models/Users';
import { signSessionToken } from '../utils/sessionToken';
import adminRoutes from './adminRoutes';
import clientRoutes from './clientRoutes';
import coachRoutes from './coachRoutes';

let mongo: MongoMemoryServer;
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  const app = express();
  app.use(express.json());
  app.use('/api/admin', adminRoutes);
  app.use('/api/clients', clientRoutes);
  app.use('/api/coaches', coachRoutes);
  server = app.listen(0);
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.close();
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Routine.deleteMany({})]);
});

const createUser = async (name: string, role: 'user' | 'coach' | 'admin', extra: Record<string, unknown> = {}) =>
  User.create({
    username: name,
    email: `${name}@x.y`,
    password: await bcrypt.hash('secreta', 4),
    role,
    ...extra,
  });

const request = (method: string, path: string, token: string, body?: unknown) =>
  fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const BAD_ID = 'no-es-un-id';

describe('ids mal formados en rutas de coach', () => {
  it('responde 400 a un clientId mal formado', async () => {
    const coach = signSessionToken(await createUser('coach', 'coach'));

    for (const [method, path, body] of [
      ['GET', `/api/clients/${BAD_ID}`],
      ['PUT', `/api/clients/${BAD_ID}`, { goals: ['Fuerza'] }],
      ['DELETE', `/api/clients/${BAD_ID}`],
      ['GET', `/api/clients/${BAD_ID}/routines`],
      ['GET', `/api/clients/${BAD_ID}/progress`],
      ['POST', `/api/clients/${BAD_ID}/routines`, { routineId: new mongoose.Types.ObjectId().toString(), name: 'X' }],
    ] as const) {
      const res = await request(method, path, coach, body);
      expect(res.status, `${method} ${path}`).toBe(400);
      expect((await res.json()).message).toBe('ID de cliente inválido');
    }
  });

  it('responde 400 a filtros de progreso o rutina mal formados de un cliente propio', async () => {
    const coachUser = await createUser('coach', 'coach');
    const coach = signSessionToken(coachUser);
    const client = await createUser('cli', 'user', { coachId: coachUser._id });

    const progress = await request('GET', `/api/clients/${client.id}/progress?routineId=${BAD_ID}`, coach);
    expect(progress.status).toBe(400);
    expect((await progress.json()).message).toBe('ID de rutina inválido');

    const dates = await request('GET', `/api/clients/${client.id}/progress?startDate=ayer`, coach);
    expect(dates.status).toBe(400);
    expect((await dates.json()).message).toBe('Fecha inválida');

    const assign = await request('POST', `/api/clients/${client.id}/routines`, coach, { routineId: BAD_ID, name: 'X' });
    expect(assign.status).toBe(400);
    expect((await assign.json()).message).toBe('ID de rutina inválido');
  });

  it('sigue devolviendo el progreso de un cliente propio con filtros válidos', async () => {
    const coachUser = await createUser('coach', 'coach');
    const client = await createUser('cli', 'user', { coachId: coachUser._id });
    const routineId = new mongoose.Types.ObjectId().toString();

    const res = await request(
      'GET',
      `/api/clients/${client.id}/progress?routineId=${routineId}&startDate=2026-01-01`,
      signSessionToken(coachUser)
    );
    expect(res.status).toBe(200);
  });
});

describe('ids mal formados en rutas de atleta', () => {
  it('responde 400 al marcar como vista una asignación con id mal formado', async () => {
    const athlete = signSessionToken(await createUser('ana', 'user'));
    const res = await request('POST', `/api/coaches/assignments/${BAD_ID}/seen`, athlete);
    expect(res.status).toBe(400);
    expect((await res.json()).message).toBe('ID de rutina inválido');
  });

  it('responde 400 a solicitudes de coach con id mal formado', async () => {
    const athlete = signSessionToken(await createUser('ana', 'user'));
    const coach = signSessionToken(await createUser('coach', 'coach'));

    const requestRes = await request('POST', '/api/coaches/requests', athlete, { id: BAD_ID });
    expect(requestRes.status).toBe(400);
    const acceptRes = await request('POST', '/api/coaches/accept', coach, { id: BAD_ID });
    expect(acceptRes.status).toBe(400);
    const rejectRes = await request('POST', '/api/coaches/reject', coach, { id: BAD_ID });
    expect(rejectRes.status).toBe(400);
  });
});

describe('ids mal formados en rutas de admin', () => {
  it('responde 400 a un usuario o solicitud con id mal formado', async () => {
    const admin = signSessionToken(await createUser('root', 'admin'));

    const user = await request('PUT', `/api/admin/users/${BAD_ID}`, admin, {
      name: 'X',
      email: 'nuevo@example.com',
      role: 'user',
    });
    expect(user.status).toBe(400);
    expect((await user.json()).message).toBe('ID de usuario inválido');

    for (const action of ['approve', 'reject']) {
      const res = await request('POST', `/api/admin/coach-requests/${BAD_ID}/${action}`, admin);
      expect(res.status, action).toBe(400);
      expect((await res.json()).message).toBe('ID de solicitud inválido');
    }
  });
});

describe('GET /api/admin/user', () => {
  it('devuelve la última solicitud de coach del usuario con sus datos', async () => {
    const user = await createUser('ana', 'user');
    const token = signSessionToken(user);
    expect((await (await request('GET', '/api/admin/user', token)).json()).data).toBeNull();

    expect((await request('POST', '/api/admin/coach-requests', token, { message: 'Quiero entrenar' })).status).toBe(
      201
    );
    const res = await request('GET', '/api/admin/user', token);

    expect(res.status).toBe(200);
    const { data } = await res.json();
    expect(data).toEqual({
      _id: expect.any(String),
      userId: { _id: user.id, name: 'ana', email: 'ana@x.y', role: 'user' },
      message: 'Quiero entrenar',
      status: 'pending',
      createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
    });
  });
});
