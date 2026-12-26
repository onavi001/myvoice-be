// Crear rutinas y días con ejercicios que traen un _id del cliente (temporal o ajeno).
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
import routineRoutes from './routineRoutes';

let mongo: MongoMemoryServer;
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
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
  await Promise.all([User.deleteMany({}), Routine.deleteMany({}), Day.deleteMany({}), Exercise.deleteMany({})]);
});

const createUser = async (name: string) =>
  User.create({ username: name, email: `${name}@x.y`, password: await bcrypt.hash('secreta', 4), role: 'user' });

const post = (path: string, body: unknown, token: string) =>
  fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });

const exercise = (overrides: Record<string, unknown> = {}) => ({
  name: 'Sentadilla',
  sets: 3,
  reps: 10,
  rest: '60',
  ...overrides,
});

describe('ejercicios con _id del cliente', () => {
  it('POST /:routineId/days ignora un id temporal (UUID) del cliente', async () => {
    const user = await createUser('ana');
    const routine = await Routine.create({ userId: user._id, name: 'Plantilla', days: [] });

    const res = await post(
      `/api/routines/${routine.id}/days`,
      { dayName: 'Lunes', exercises: [exercise({ _id: '0b6a3f3e-8a0e-4d6b-9a57-2f1f5c1d9e10' })] },
      signSessionToken(user)
    );

    expect(res.status).toBe(201);
    const saved = await Routine.findById(routine.id).populate({ path: 'days', populate: { path: 'exercises' } });
    const [day] = saved!.days as unknown as { exercises: { name: string; _id: mongoose.Types.ObjectId }[] }[];
    expect(day.exercises).toHaveLength(1);
    expect(day.exercises[0].name).toBe('Sentadilla');
    expect(mongoose.isValidObjectId(day.exercises[0]._id)).toBe(true);
  });

  it('POST /:routineId/days no reutiliza el _id de un ejercicio de otro usuario', async () => {
    const owner = await createUser('dueno');
    const other = await createUser('otro');
    const foreign = await Exercise.create(exercise({ name: 'Press ajeno' }));
    const routine = await Routine.create({ userId: other._id, name: 'Mía', days: [] });

    const res = await post(
      `/api/routines/${routine.id}/days`,
      { dayName: 'Lunes', exercises: [exercise({ _id: foreign.id, name: 'Copia' })] },
      signSessionToken(other)
    );

    expect(res.status).toBe(201);
    expect((await Exercise.findById(foreign.id))!.name).toBe('Press ajeno');
    expect(await Exercise.countDocuments({ name: 'Copia' })).toBe(1);
    expect(owner).toBeTruthy();
  });

  it('POST / crea la rutina aunque los ejercicios traigan ids temporales', async () => {
    const user = await createUser('ana');
    const res = await post(
      '/api/routines',
      {
        name: 'Fuerza',
        days: [
          { dayName: 'Lunes', exercises: [exercise({ _id: 'tmp-123' }), exercise({ _id: 'tmp-456', name: 'Remo' })] },
        ],
      },
      signSessionToken(user)
    );

    expect(res.status).toBe(201);
    expect(await Exercise.countDocuments({})).toBe(2);
  });
});

describe('ids de rutina mal formados', () => {
  it('POST /:routineId/days responde 400 y no crea el día', async () => {
    const user = await createUser('ana');

    const res = await post(
      '/api/routines/no-es-un-id/days',
      { dayName: 'Lunes', exercises: [] },
      signSessionToken(user)
    );

    expect(res.status).toBe(400);
    expect((await res.json()).message).toBe('ID de rutina inválido');
    expect(await Day.countDocuments({})).toBe(0);
  });
});

describe('plan de inicio y su etapa', () => {
  it('POST / guarda starterPlan con etapa 1 y PUT sube la etapa sin perder las marcas ni los datos del día', async () => {
    const user = await createUser('ana');
    const token = signSessionToken(user);
    const created = await post('/api/routines', { name: 'Plan de inicio', days: [], starterPlan: true }, token);
    expect(created.status).toBe(201);
    const routine = (await created.json()).data;
    expect(routine).toMatchObject({ starterPlan: true, starterStage: 1 });

    await post(
      `/api/routines/${routine._id}/days`,
      { dayName: 'Lunes', musclesWorked: ['pierna'], exercises: [exercise({ completed: true })] },
      token
    );
    const saved = await Routine.findById(routine._id).populate({ path: 'days', populate: { path: 'exercises' } });
    const [day] = saved!.days as unknown as {
      _id: mongoose.Types.ObjectId;
      exercises: { _id: mongoose.Types.ObjectId }[];
    }[];

    const res = await fetch(`${baseUrl}/api/routines/${routine._id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        routineData: {
          starterStage: 2,
          days: [
            {
              _id: day._id.toString(),
              dayName: 'Lunes',
              musclesWorked: ['pierna'],
              exercises: [{ _id: day.exercises[0]._id.toString(), sets: 4 }],
            },
          ],
        },
      }),
    });

    expect(res.status).toBe(200);
    const updated = (await res.json()).data;
    expect(updated).toMatchObject({ name: 'Plan de inicio', starterPlan: true, starterStage: 2 });
    expect(updated.days[0].musclesWorked).toEqual(['pierna']);
    expect(updated.days[0].exercises[0]).toMatchObject({ name: 'Sentadilla', sets: 4, reps: 10, completed: true });
  });

  it('una rutina normal no tiene etapa y rechaza etapas fuera de 1-3', async () => {
    const user = await createUser('ana');
    const token = signSessionToken(user);
    const routine = (await (await post('/api/routines', { name: 'Mía', days: [] }, token)).json()).data;
    expect(routine.starterPlan).toBeUndefined();
    expect(routine.starterStage).toBeUndefined();

    const res = await fetch(`${baseUrl}/api/routines/${routine._id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ routineData: { starterStage: 7, days: [] } }),
    });
    expect(res.status).toBe(400);
  });
});
