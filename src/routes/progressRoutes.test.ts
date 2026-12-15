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
