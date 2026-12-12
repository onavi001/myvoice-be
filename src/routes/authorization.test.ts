// Pruebas de autorización de punta a punta: entradas maliciosas contra las rutas reales.
import express from 'express';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import CoachRequest from '../models/CoachRequest';
import Day from '../models/Day';
import Exercise from '../models/Exercise';
import Routine from '../models/Routine';
import User from '../models/Users';
import '../models/Video'; // populate('videos') necesita el modelo registrado, como en el servidor real
import { signSessionToken } from '../utils/sessionToken';
import authRoutes from './authRoutes';
import coachRoutes from './coachRoutes';
import exerciseRoutes from './exerciseRoutes';
import userRoutes from './userRoutes';

vi.mock('../utils/email', () => ({ sendEmail: vi.fn() }));
const { sendEmail } = await import('../utils/email');

let mongo: MongoMemoryServer;
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/coaches', coachRoutes);
  app.use('/api/exercises', exerciseRoutes);
  server = app.listen(0);
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.close();
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  vi.mocked(sendEmail).mockClear();
  await Promise.all([
    User.deleteMany({}),
    CoachRequest.deleteMany({}),
    Routine.deleteMany({}),
    Day.deleteMany({}),
    Exercise.deleteMany({}),
  ]);
});

const createUser = async (name: string, role: 'user' | 'coach' | 'admin' = 'user') =>
  User.create({ username: name, email: `${name}@x.y`, password: await bcrypt.hash('secreta', 4), role });

const post = (path: string, body: unknown, token?: string) =>
  fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });

describe('POST /api/coaches/accept', () => {
  it('no permite vincular a un usuario que no envió la solicitud usando operadores', async () => {
    const victim = await createUser('victima'); // cuenta más antigua: la primera que devuelve Mongo
    const coach = await createUser('coach', 'coach');
    const accomplice = await createUser('complice');
    await CoachRequest.create({ userId: accomplice._id, coachId: coach._id, status: 'pending' });

    const res = await post('/api/coaches/accept', { id: { $in: [accomplice.id, victim.id] } }, signSessionToken(coach));

    expect(res.status).toBe(400);
    expect((await User.findById(victim._id).lean())!.coachId).toBeUndefined();
  });

  it('acepta una solicitud legítima', async () => {
    const coach = await createUser('coach', 'coach');
    const client = await createUser('cliente');
    await CoachRequest.create({ userId: client._id, coachId: coach._id, status: 'pending' });

    const res = await post('/api/coaches/accept', { id: client.id }, signSessionToken(coach));

    expect(res.status).toBe(201);
    expect(String((await User.findById(client._id).lean())!.coachId)).toBe(coach.id);
  });
});
