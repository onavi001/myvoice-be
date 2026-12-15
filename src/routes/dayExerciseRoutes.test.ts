// Días y ejercicios: solo los edita quien tiene acceso a su rutina, con ids y nombres válidos.
import express from 'express';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import Day from '../models/Day';
import Exercise from '../models/Exercise';
import Routine from '../models/Routine';
import User from '../models/Users';
import '../models/Video'; // populate('videos') necesita el modelo registrado, como en el servidor real
import { signSessionToken } from '../utils/sessionToken';
import dayRoutes from './dayRoutes';
import exerciseRoutes from './exerciseRoutes';

let mongo: MongoMemoryServer;
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  const app = express();
  app.use(express.json());
  app.use('/api/days', dayRoutes);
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
  await Promise.all([User.deleteMany({}), Routine.deleteMany({}), Day.deleteMany({}), Exercise.deleteMany({})]);
});

const createUser = async (name: string) =>
  User.create({ username: name, email: `${name}@x.y`, password: await bcrypt.hash('secreta', 4), role: 'user' });

const request = (method: string, path: string, token: string, body?: unknown) =>
  fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

/** Una rutina de `ownerId` con un día "Lunes" y un ejercicio completado. */
async function createRoutine(ownerId: mongoose.Types.ObjectId) {
  const exercise = await Exercise.create({ name: 'Sentadilla', sets: 3, reps: 10, rest: '60', completed: true });
  const day = await Day.create({ dayName: 'Lunes', exercises: [exercise._id] });
  await Routine.create({ userId: ownerId, name: 'Fuerza', days: [day._id] });
  return { day, exercise };
}

describe('acceso a días y ejercicios de otro usuario', () => {
  it('no deja renombrar, borrar, reiniciar ni añadir ejercicios a un día ajeno', async () => {
    const ana = await createUser('ana');
    const bea = signSessionToken(await createUser('bea'));
    const { day, exercise } = await createRoutine(ana._id);

    expect((await request('PUT', `/api/days/${day.id}`, bea, { dayName: 'Robado' })).status).toBe(403);
    expect((await request('PUT', `/api/days/${day.id}/reset`, bea)).status).toBe(403);
    expect((await request('POST', `/api/days/${day.id}/exercises`, bea, { name: 'Intruso' })).status).toBe(403);
    expect((await request('DELETE', `/api/days/${day.id}`, bea)).status).toBe(403);

    const saved = await Day.findById(day.id).lean();
    expect(saved?.dayName).toBe('Lunes');
    expect(saved?.exercises).toHaveLength(1);
    expect((await Exercise.findById(exercise.id).lean())?.completed).toBe(true);
  });

  it('no deja editar ni borrar un ejercicio ajeno', async () => {
    const ana = await createUser('ana');
    const bea = signSessionToken(await createUser('bea'));
    const { exercise } = await createRoutine(ana._id);

    expect((await request('PUT', `/api/exercises/${exercise.id}`, bea, { sets: 1 })).status).toBe(403);
    expect((await request('DELETE', `/api/exercises/${exercise.id}`, bea)).status).toBe(403);
    expect((await Exercise.findById(exercise.id).lean())?.sets).toBe(3);
  });
});

describe('renombrar un día', () => {
  it('el dueño lo renombra', async () => {
    const ana = await createUser('ana');
    const { day } = await createRoutine(ana._id);
    const res = await request('PUT', `/api/days/${day.id}`, signSessionToken(ana), { dayName: 'Martes' });
    expect(res.status).toBe(200);
    expect((await Day.findById(day.id).lean())?.dayName).toBe('Martes');
  });

  it.each(['', '   '])('rechaza el nombre %j con 400 y conserva el anterior', async (dayName) => {
    const ana = await createUser('ana');
    const { day } = await createRoutine(ana._id);
    const res = await request('PUT', `/api/days/${day.id}`, signSessionToken(ana), { dayName });
    expect(res.status).toBe(400);
    expect((await Day.findById(day.id).lean())?.dayName).toBe('Lunes');
  });
});

describe('ids mal formados', () => {
  it('responden 400, no 500', async () => {
    const token = signSessionToken(await createUser('ana'));
    expect((await request('PUT', '/api/days/abc', token, { dayName: 'Martes' })).status).toBe(400);
    expect((await request('DELETE', '/api/days/abc', token)).status).toBe(400);
    expect((await request('PUT', '/api/days/abc/reset', token)).status).toBe(400);
    expect((await request('POST', '/api/days/abc/exercises', token, { name: 'Sentadilla' })).status).toBe(400);
    expect((await request('PUT', '/api/exercises/abc', token, { sets: 1 })).status).toBe(400);
    expect((await request('DELETE', '/api/exercises/abc', token)).status).toBe(400);
  });
});
