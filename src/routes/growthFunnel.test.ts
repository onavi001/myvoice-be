// Embudo de usuarios nuevos para el admin: registro → rutina → primer entrenamiento → vuelve la 2.ª semana.
import express from 'express';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import Progress from '../models/Progress';
import Routine from '../models/Routine';
import User from '../models/Users';
import { signSessionToken } from '../utils/sessionToken';
import adminRoutes from './adminRoutes';

let mongo: MongoMemoryServer;
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  const app = express();
  app.use(express.json());
  app.use('/api/admin', adminRoutes);
  server = app.listen(0);
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.close();
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Routine.deleteMany({}), Progress.deleteMany({})]);
});

const DAY = 24 * 60 * 60 * 1000;
let seq = 0;

const createUser = (role: 'user' | 'coach' | 'admin', daysAgo: number) => {
  seq += 1;
  return User.create({
    username: `u${seq}`,
    email: `u${seq}@x.y`,
    password: 'x',
    role,
    createdAt: new Date(Date.now() - daysAgo * DAY),
  });
};

const train = (userId: mongoose.Types.ObjectId, date: Date) =>
  Progress.create({
    userId,
    routineId: new mongoose.Types.ObjectId(),
    routineName: 'R',
    dayId: new mongoose.Types.ObjectId(),
    dayName: 'Día 1',
    exerciseId: new mongoose.Types.ObjectId(),
    exerciseName: 'Sentadilla',
    sets: 3,
    reps: 8,
    date,
    completed: true,
  });

const get = (path: string, token: string) =>
  fetch(`${baseUrl}${path}`, { headers: { Authorization: `Bearer ${token}` } });

describe('GET /api/admin/growth', () => {
  it('solo lo ve un admin', async () => {
    const user = await createUser('user', 1);
    const res = await get('/api/admin/growth', signSessionToken(user));
    expect(res.status).toBe(403);
  });

  it('cuenta cada paso del embudo de los usuarios nuevos', async () => {
    const admin = await createUser('admin', 400);
    // Solo se registró.
    await createUser('user', 20);
    // Creó rutina, no entrenó.
    const withRoutine = await createUser('user', 20);
    await Routine.create({ userId: withRoutine._id, name: 'R' });
    // Entrenó la primera semana y volvió en la segunda.
    const loyal = await createUser('user', 20);
    await Routine.create({ userId: loyal._id, name: 'R' });
    await train(loyal._id, new Date(loyal.createdAt.getTime() + 1 * DAY));
    await train(loyal._id, new Date(loyal.createdAt.getTime() + 9 * DAY));
    // Entrenó solo el primer día.
    const once = await createUser('user', 20);
    await Routine.create({ userId: once._id, name: 'R' });
    await train(once._id, new Date(once.createdAt.getTime() + 2 * 60 * 60 * 1000));
    // Recién registrado: aún no puede contar para la 2.ª semana.
    const fresh = await createUser('user', 3);
    await train(fresh._id, new Date());
    // Fuera de la ventana pedida y coaches: no cuentan.
    await createUser('user', 200);
    await createUser('coach', 5);

    const res = await get('/api/admin/growth?weeks=8', signSessionToken(admin));
    expect(res.status).toBe(200);
    const { data } = await res.json();
    expect(data.totals).toEqual({
      registered: 5,
      createdRoutine: 3,
      trained: 3,
      week2Eligible: 4,
      returnedWeek2: 1,
    });
    expect(data.activeLast7Days).toBe(1);
    expect(data.weeks).toBe(8);
    const cohortSum = data.cohorts.reduce((n: number, c: { registered: number }) => n + c.registered, 0);
    expect(cohortSum).toBe(5);
    expect(data.cohorts[0].weekStart < data.cohorts[data.cohorts.length - 1].weekStart).toBe(true);
  });

  it('cuenta el embudo del plan de inicio por plan: entrenos, 2.ª semana y subida de nivel', async () => {
    const admin = await createUser('admin', 400);
    const user = await createUser('user', 30);
    const plan = (daysAgo: number, extra: Record<string, unknown> = {}) =>
      Routine.create({
        userId: user._id,
        name: 'Plan de inicio',
        starterPlan: true,
        starterStage: 1,
        createdAt: new Date(Date.now() - daysAgo * DAY),
        ...extra,
      });
    const session = (
      routineId: mongoose.Types.ObjectId,
      at: Date,
      dayId = new mongoose.Types.ObjectId(),
      done = true
    ) =>
      Progress.create({
        userId: user._id,
        routineId,
        routineName: 'Plan de inicio',
        dayId,
        dayName: 'Día 1',
        exerciseId: new mongoose.Types.ObjectId(),
        exerciseName: 'Sentadilla',
        sets: 3,
        reps: 10,
        date: at,
        completed: done,
      });

    // Creado y nunca entrenado.
    await plan(20);
    // Entrenó 3 sesiones (dos ejercicios del mismo día y fecha son una sola), volvió la 2.ª semana y subió de nivel.
    const loyal = await plan(20, { starterStage: 2 });
    const start = loyal.createdAt.getTime();
    const day = new mongoose.Types.ObjectId();
    await session(loyal._id, new Date(start + 1 * DAY), day);
    await session(loyal._id, new Date(start + 1 * DAY + 60_000), day);
    await session(loyal._id, new Date(start + 3 * DAY));
    await session(loyal._id, new Date(start + 8 * DAY));
    // Un ejercicio desmarcado no cuenta como entreno.
    const unchecked = await plan(20);
    await session(unchecked._id, new Date(unchecked.createdAt.getTime() + DAY), undefined, false);
    // Reciente: entrenó, pero aún no puede contar para la 2.ª semana.
    const fresh = await plan(2);
    await session(fresh._id, new Date());
    // Rutina normal y plan fuera de la ventana: no cuentan.
    await Routine.create({ userId: user._id, name: 'Mía' });
    await plan(200);

    const res = await get('/api/admin/growth?weeks=8', signSessionToken(admin));
    const { data } = await res.json();
    expect(data.starter).toEqual({
      plans: 4,
      firstWorkout: 2,
      threeWorkouts: 1,
      week2Eligible: 3,
      returnedWeek2: 1,
      leveledUp: 1,
    });
  });

  it('rechaza un número de semanas inválido', async () => {
    const admin = await createUser('admin', 400);
    const res = await get('/api/admin/growth?weeks=abc', signSessionToken(admin));
    expect(res.status).toBe(400);
  });
});
