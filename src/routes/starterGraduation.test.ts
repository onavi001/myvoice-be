// Graduación del plan de inicio: plan intermedio al instante (sin IA) o registrar que eligió la IA.
import express from 'express';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import Day from '../models/Day';
import Exercise from '../models/Exercise';
import Routine from '../models/Routine';
import StarterGraduation from '../models/StarterGraduation';
import User from '../models/Users';
import '../models/Video';
import { createRoutineWithRelations } from '../services/routineService';
import { buildStarterRoutine } from '../services/starterPlans';
import { LIMITS } from '../validators/limits';
import { signSessionToken } from '../utils/sessionToken';
import routineRoutes from './routineRoutes';

let mongo: MongoMemoryServer;
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await StarterGraduation.init();
  const app = express();
  app.use(express.json());
  app.use('/api/routines', routineRoutes);
  server = app.listen(0);
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.close();
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await Promise.all(
    [User, Routine, Day, Exercise, StarterGraduation].map((model) =>
      (model as unknown as mongoose.Model<unknown>).deleteMany({})
    )
  );
});

let seq = 0;
const createUser = async () => {
  seq += 1;
  return User.create({ username: `u${seq}`, email: `u${seq}@x.y`, password: 'x', role: 'user' });
};

const starterFor = async (userId: string, starterPlan = true) => {
  const draft = buildStarterRoutine({
    name: 'Mi rutina',
    goal: 'hipertrofia',
    days: 3,
    equipment: 'casa',
    focus: 'pierna_gluteo',
    sessionDurationMin: 45,
    heightCm: 170,
    weightKg: 70,
  });
  return createRoutineWithRelations({ userId, name: draft.name, days: draft.days, starterPlan });
};

const graduate = (routineId: string, body: unknown, token: string) =>
  fetch(`${baseUrl}/api/routines/${routineId}/graduate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });

describe('POST /api/routines/:routineId/graduate', () => {
  it('«standard» crea el plan intermedio con los mismos días y enfoque, y conserva el de inicio', async () => {
    const user = await createUser();
    const starterId = await starterFor(String(user._id));

    const res = await graduate(starterId, { mode: 'standard' }, signSessionToken(user));

    expect(res.status).toBe(201);
    const { data } = await res.json();
    expect(data.routine.name).toBe('Plan intermedio (hipertrofia)');
    expect(data.routine.starterPlan).toBeFalsy();
    expect(data.routine.days.map((d: { dayName: string }) => d.dayName)).toEqual([
      'Pierna y glúteo A',
      'Pierna y glúteo B',
      'Pierna y glúteo C',
    ]);
    const names = data.routine.days.flatMap((d: { exercises: { name: string }[] }) => d.exercises.map((e) => e.name));
    expect(names).toContain('Sentadilla búlgara');
    expect(await Routine.countDocuments({ userId: user._id })).toBe(2);
    expect(await StarterGraduation.findOne({ starterRoutineId: starterId }).lean()).toMatchObject({
      mode: 'standard',
    });
  });

  it('«ai» solo registra la graduación (la rutina la crea luego la IA) y no duplica', async () => {
    const user = await createUser();
    const starterId = await starterFor(String(user._id));
    const token = signSessionToken(user);

    const res = await graduate(starterId, { mode: 'ai' }, token);
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual({ routine: null });
    await graduate(starterId, { mode: 'standard' }, token);

    expect(await StarterGraduation.countDocuments({ starterRoutineId: starterId })).toBe(1);
    expect(await StarterGraduation.findOne({ starterRoutineId: starterId }).lean()).toMatchObject({ mode: 'standard' });
  });

  it('rechaza rutinas que no son plan de inicio, de otra persona, modos inválidos e ids malos', async () => {
    const ana = await createUser();
    const leo = await createUser();
    const normal = await starterFor(String(ana._id), false);
    const anaStarter = await starterFor(String(ana._id));
    const token = signSessionToken(leo);

    expect((await graduate(normal, { mode: 'standard' }, signSessionToken(ana))).status).toBe(400);
    expect((await graduate(anaStarter, { mode: 'standard' }, token)).status).toBe(403);
    expect((await graduate(anaStarter, { mode: 'otro' }, signSessionToken(ana))).status).toBe(400);
    expect((await graduate('no-es-id', { mode: 'ai' }, token)).status).toBe(400);
    expect((await graduate(new mongoose.Types.ObjectId().toString(), { mode: 'ai' }, token)).status).toBe(404);
    expect(await StarterGraduation.countDocuments()).toBe(0);
  });

  it('respeta el tope de rutinas por usuario', async () => {
    const user = await createUser();
    const starterId = await starterFor(String(user._id));
    await Routine.insertMany(
      Array.from({ length: LIMITS.routinesPerUser - 1 }, (_, i) => ({ userId: user._id, name: `R${i}`, days: [] }))
    );

    const res = await graduate(starterId, { mode: 'standard' }, signSessionToken(user));

    expect(res.status).toBe(400);
    expect(await StarterGraduation.countDocuments()).toBe(0);
  });
});
