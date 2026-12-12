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
import Video from '../models/Video'; // populate('videos') necesita el modelo registrado, como en el servidor real
import { signSessionToken } from '../utils/sessionToken';
import adminRoutes from './adminRoutes';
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
  app.use('/api/admin', adminRoutes);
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

describe('autenticación', () => {
  it('login no acepta operadores en el correo', async () => {
    await createUser('ana');
    const res = await post('/api/auth/login', { email: { $ne: null }, password: 'secreta' });
    expect(res.status).toBe(400);
  });

  it('login responde igual si el correo no existe o la contraseña es incorrecta', async () => {
    await createUser('ana');
    const unknown = await post('/api/auth/login', { email: 'nadie@x.y', password: 'secreta' });
    const wrong = await post('/api/auth/login', { email: 'ana@x.y', password: 'otra' });
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect((await unknown.json()).message).toBe((await wrong.json()).message);
  });

  it('login correcto sigue funcionando', async () => {
    await createUser('ana');
    const res = await post('/api/auth/login', { email: 'ana@x.y', password: 'secreta' });
    expect(res.status).toBe(200);
  });

  it('forgot-password no envía correos a usuarios elegidos por patrón', async () => {
    await createUser('ana');
    const res = await post('/api/auth/forgot-password', { email: { $regex: '^a' } });
    expect(res.status).toBe(400);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('el registro rechaza cuerpos incompletos con 400', async () => {
    const res = await post('/api/users', { username: 'x', email: 'x@x.y' });
    expect(res.status).toBe(400);
  });
});

describe('PUT /api/exercises/:id', () => {
  it('ignora campos desconocidos y operadores, y acepta el cuerpo que manda la app', async () => {
    const user = await createUser('ana');
    const exercise = await Exercise.create({ name: 'Press', sets: 3, reps: 10 });
    const day = await Day.create({ dayName: 'Día', exercises: [exercise._id] });
    await Routine.create({ userId: user._id, name: 'R', days: [day._id] });

    const res = await fetch(`${baseUrl}/api/exercises/${exercise.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${signSessionToken(user)}` },
      body: JSON.stringify({ _id: exercise.id, __v: 0, name: 'Press banca', sets: 4, videos: [], $unset: { name: 1 } }),
    });

    expect(res.status).toBe(200);
    const saved = await Exercise.findById(exercise._id).lean();
    expect(saved).toMatchObject({ name: 'Press banca', sets: 4 });
  });

  it('guarda los videos como ids y rechaza videos sin crear con 400', async () => {
    const user = await createUser('ana');
    const exercise = await Exercise.create({ name: 'Press', sets: 3, reps: 10 });
    const day = await Day.create({ dayName: 'Día', exercises: [exercise._id] });
    await Routine.create({ userId: user._id, name: 'R', days: [day._id] });
    const [a, b] = await Video.create([
      { url: 'https://www.youtube.com/embed/aaaaaaaaaaa', isCurrent: true },
      { url: 'https://www.youtube.com/embed/bbbbbbbbbbb', isCurrent: false },
    ]);
    const put = (videos: unknown) =>
      fetch(`${baseUrl}/api/exercises/${exercise.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${signSessionToken(user)}` },
        body: JSON.stringify({ videos }),
      });

    // Como id y como video poblado (lo que manda la app al editar el ejercicio completo).
    const ok = await put([a.id, { _id: b.id, url: b.url, isCurrent: false, __v: 0 }]);
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as { data: { videos: { url: string }[] } };
    expect(body.data.videos.map((v) => v.url)).toEqual([a.url, b.url]);

    for (const bad of [[{ url: 'https://youtu.be/ccccccccccc', isCurrent: false }], ['no-es-un-id'], [{ $gt: '' }]]) {
      expect((await put(bad)).status, JSON.stringify(bad)).toBe(400);
    }
    const saved = await Exercise.findById(exercise._id).lean();
    expect(saved!.videos.map(String)).toEqual([a.id, b.id]);
  });
});

describe('PUT /api/admin/users/:id', () => {
  const put = (id: string, body: unknown, token: string) =>
    fetch(`${baseUrl}/api/admin/users/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });

  it('acepta los nombres que permite el registro (acentos, ñ, apóstrofos, cortos)', async () => {
    const admin = await createUser('admin', 'admin');
    const token = signSessionToken(admin);
    for (const name of ['José Núñez', "D'Angelo", 'Al', 'María-José O.']) {
      const target = await createUser(`t${Math.random().toString(36).slice(2, 8)}`);
      const res = await put(target.id, { name, email: `${target.username}@correo.com`, role: 'coach' }, token);
      expect(res.status, name).toBe(200);
      expect(await User.findById(target._id).lean()).toMatchObject({ username: name, role: 'coach' });
    }
  });

  it('sigue rechazando nombres vacíos o demasiado largos y roles inválidos', async () => {
    const admin = await createUser('admin', 'admin');
    const target = await createUser('ana');
    const token = signSessionToken(admin);
    for (const body of [
      { name: '   ', email: 'ana@correo.com', role: 'user' },
      { name: 'x'.repeat(81), email: 'ana@correo.com', role: 'user' },
      { name: 'Ana', email: 'ana@correo.com', role: 'superadmin' },
      { name: 'Ana', email: 'no-es-correo', role: 'user' },
    ]) {
      expect((await put(target.id, body, token)).status, JSON.stringify(body)).toBe(400);
    }
    expect(await User.findById(target._id).lean()).toMatchObject({ username: 'ana', role: 'user' });
  });

  it('un usuario que no es admin no puede editar usuarios', async () => {
    const user = await createUser('leo');
    const target = await createUser('ana');
    const res = await put(target.id, { name: 'Ana', email: 'ana@correo.com', role: 'admin' }, signSessionToken(user));
    expect(res.status).toBe(403);
  });
});
