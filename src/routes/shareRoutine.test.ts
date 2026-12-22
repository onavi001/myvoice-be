// Compartir una rutina por enlace: el dueño genera un código y cualquiera ve la rutina sin datos personales.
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
import Video from '../models/Video'; // populate('videos') necesita el modelo registrado
import { signSessionToken } from '../utils/sessionToken';
import routineRoutes from './routineRoutes';
import sharedRoutineRoutes from './sharedRoutineRoutes';

void Video;

let mongo: MongoMemoryServer;
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  const app = express();
  app.use(express.json());
  app.use('/api/routines', routineRoutes);
  app.use('/api/shared-routines', sharedRoutineRoutes);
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

async function ownedRoutine(userId: mongoose.Types.ObjectId) {
  const exercise = await Exercise.create({
    name: 'Sentadilla',
    muscleGroup: ['Pierna'],
    sets: 4,
    reps: 8,
    weight: 80,
    rest: '90',
    tips: ['Espalda recta'],
    notes: 'Me dolió la rodilla',
    completed: true,
  });
  const day = await Day.create({ dayName: 'Pierna', musclesWorked: ['Pierna'], exercises: [exercise._id] });
  return Routine.create({ userId, name: 'Fuerza', days: [day._id] });
}

const call = (method: string, path: string, token?: string) =>
  fetch(`${baseUrl}${path}`, {
    method,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

describe('compartir rutina', () => {
  it('el dueño obtiene un enlace estable y cualquiera ve la rutina sin datos personales', async () => {
    const ana = await createUser('zoeUsuaria');
    const routine = await ownedRoutine(ana._id);
    const token = signSessionToken(ana);

    const first = await call('POST', `/api/routines/${routine.id}/share`, token);
    expect(first.status).toBe(200);
    const { shareCode } = (await first.json()).data;
    expect(shareCode).toMatch(/^[A-Za-z0-9_-]{12}$/);
    const again = await call('POST', `/api/routines/${routine.id}/share`, token);
    expect((await again.json()).data.shareCode).toBe(shareCode);

    const shared = await call('GET', `/api/shared-routines/${shareCode}`);
    expect(shared.status).toBe(200);
    const { data } = await shared.json();
    expect(data.name).toBe('Fuerza');
    expect(data.days[0].dayName).toBe('Pierna');
    expect(data.days[0].exercises[0]).toMatchObject({ name: 'Sentadilla', sets: 4, reps: 8, rest: '90' });
    const raw = JSON.stringify(data);
    for (const leaked of ['Me dolió la rodilla', 'zoeUsuaria', 'userId', '"weight"', 'completed']) {
      expect(raw).not.toContain(leaked);
    }
  });

  it('otra persona no puede compartir una rutina ajena', async () => {
    const ana = await createUser('ana');
    const leo = await createUser('leo');
    const routine = await ownedRoutine(ana._id);
    const res = await call('POST', `/api/routines/${routine.id}/share`, signSessionToken(leo));
    expect(res.status).toBe(403);
  });

  it('dejar de compartir invalida el enlace', async () => {
    const ana = await createUser('ana');
    const routine = await ownedRoutine(ana._id);
    const token = signSessionToken(ana);
    const { shareCode } = (await (await call('POST', `/api/routines/${routine.id}/share`, token)).json()).data;
    expect((await call('DELETE', `/api/routines/${routine.id}/share`, token)).status).toBe(200);
    expect((await call('GET', `/api/shared-routines/${shareCode}`)).status).toBe(404);
  });

  it('un código inexistente o mal formado da 404', async () => {
    expect((await call('GET', '/api/shared-routines/noexiste1234')).status).toBe(404);
    expect((await call('GET', '/api/shared-routines/%24where')).status).toBe(404);
  });
});
