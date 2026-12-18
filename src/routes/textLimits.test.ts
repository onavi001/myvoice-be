// Límites de tamaño en lo que escribe el usuario: rutinas, días, ejercicios, progreso y perfil.
import express from 'express';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import Day from '../models/Day';
import Exercise from '../models/Exercise';
import Progress from '../models/Progress';
import Routine from '../models/Routine';
import User from '../models/Users';
import '../models/Video';
import { signSessionToken } from '../utils/sessionToken';
import dayRoutes from './dayRoutes';
import exerciseRoutes from './exerciseRoutes';
import profileRoutes from './profileRoutes';
import progressRoutes from './progressRoutes';
import routineRoutes from './routineRoutes';

let mongo: MongoMemoryServer;
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  const app = express();
  app.use(express.json({ limit: '10mb' }));
  app.use('/api/routines', routineRoutes);
  app.use('/api/days', dayRoutes);
  app.use('/api/exercises', exerciseRoutes);
  app.use('/api/progress', progressRoutes);
  app.use('/api/profile', profileRoutes);
  server = app.listen(0);
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.close();
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Routine.deleteMany({}),
    Day.deleteMany({}),
    Exercise.deleteMany({}),
    Progress.deleteMany({}),
  ]);
});

const createUser = async () =>
  User.create({ username: 'ana', email: 'ana@x.y', password: await bcrypt.hash('secreta', 4), role: 'user' });

const request = (method: string, path: string, token: string, body: unknown) =>
  fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });

const text = (length: number) => 'a'.repeat(length);

const exercise = (overrides: Record<string, unknown> = {}) => ({
  name: 'Sentadilla',
  sets: 3,
  reps: 10,
  rest: '60',
  ...overrides,
});

const routineWith = (overrides: {
  name?: string;
  day?: Record<string, unknown>;
  exercise?: Record<string, unknown>;
}) => ({
  name: overrides.name ?? 'Fuerza',
  days: [{ dayName: 'Lunes', ...overrides.day, exercises: [exercise(overrides.exercise)] }],
});

const seedRoutine = async (userId: mongoose.Types.ObjectId) => {
  const ex = await Exercise.create(exercise());
  const day = await Day.create({ dayName: 'Lunes', exercises: [ex._id] });
  await Routine.create({ userId, name: 'Fuerza', days: [day._id] });
  return { day, ex };
};

describe('límites de texto', () => {
  it('acepta una rutina con todo justo en el límite', async () => {
    const user = await createUser();
    const body = routineWith({
      name: text(200),
      day: { explanation: text(4000), warmupOptions: Array(30).fill(text(200)) },
      exercise: { name: text(200), notes: text(4000), tips: Array(30).fill(text(500)) },
    });

    const res = await request('POST', '/api/routines', signSessionToken(user), body);

    expect(res.status).toBe(201);
  });

  it.each([
    ['el nombre de la rutina', { name: text(201) }, 'Nombre: máximo 200 caracteres'],
    ['la explicación del día', { day: { explanation: text(4001) } }, 'Explicación: máximo 4000 caracteres'],
    [
      'demasiados calentamientos',
      { day: { warmupOptions: Array(31).fill('trote') } },
      'Calentamiento: máximo 30 elementos',
    ],
    ['las notas del ejercicio', { exercise: { notes: text(4001) } }, 'Notas: máximo 4000 caracteres'],
    ['un consejo', { exercise: { tips: [text(501)] } }, 'Consejos: máximo 500 caracteres'],
  ])('POST /api/routines rechaza %s y no guarda nada', async (_label, overrides, message) => {
    const user = await createUser();

    const res = await request('POST', '/api/routines', signSessionToken(user), routineWith(overrides));

    expect(res.status).toBe(400);
    expect((await res.json()).message).toBe(message);
    expect(await Routine.countDocuments()).toBe(0);
  });

  it('PUT /api/days/:id rechaza un nombre de día demasiado largo', async () => {
    const user = await createUser();
    const { day } = await seedRoutine(user._id);

    const res = await request('PUT', `/api/days/${day.id}`, signSessionToken(user), { dayName: text(201) });

    expect(res.status).toBe(400);
    expect((await res.json()).message).toBe('Nombre del día: máximo 200 caracteres');
    expect((await Day.findById(day.id).lean())?.dayName).toBe('Lunes');
  });

  it('PUT /api/exercises/:id rechaza demasiados consejos', async () => {
    const user = await createUser();
    const { ex } = await seedRoutine(user._id);

    const res = await request('PUT', `/api/exercises/${ex.id}`, signSessionToken(user), {
      tips: Array(31).fill('espalda recta'),
    });

    expect(res.status).toBe(400);
    expect((await res.json()).message).toBe('Consejos: máximo 30 elementos');
  });

  it('POST /api/days/:id/exercises rechaza notas demasiado largas', async () => {
    const user = await createUser();
    const { day } = await seedRoutine(user._id);

    const res = await request(
      'POST',
      `/api/days/${day.id}/exercises`,
      signSessionToken(user),
      exercise({ notes: text(4001) })
    );

    expect(res.status).toBe(400);
    expect((await res.json()).message).toBe('Notas: máximo 4000 caracteres');
  });

  it('POST /api/progress rechaza notas demasiado largas', async () => {
    const user = await createUser();
    const id = () => new mongoose.Types.ObjectId().toString();

    const res = await request('POST', '/api/progress', signSessionToken(user), {
      routineId: id(),
      routineName: 'Fuerza',
      dayId: id(),
      dayName: 'Lunes',
      exerciseId: id(),
      exerciseName: 'Sentadilla',
      sets: 3,
      reps: 10,
      notes: text(4001),
    });

    expect(res.status).toBe(400);
    expect((await res.json()).message).toBe('Notas: máximo 4000 caracteres');
    expect(await Progress.countDocuments()).toBe(0);
  });

  it('PUT /api/profile dice qué pasa con una lista de objetivos demasiado larga', async () => {
    const user = await createUser();

    const res = await request('PUT', '/api/profile', signSessionToken(user), { goals: Array(31).fill('fuerza') });

    expect(res.status).toBe(400);
    expect((await res.json()).message).toBe('Objetivos: máximo 30 elementos');
  });

  it('PUT /api/profile rechaza una biografía demasiado larga', async () => {
    const user = await createUser();

    const res = await request('PUT', '/api/profile', signSessionToken(user), { bio: text(2001) });

    expect(res.status).toBe(400);
    expect((await res.json()).message).toBe('Biografía: máximo 2000 caracteres');
  });

  it.each([
    ['series', { sets: 101 }, 'Series: máximo 100'],
    ['repeticiones', { reps: 1001 }, 'Repeticiones: máximo 1000'],
    ['peso', { weight: 2001 }, 'Peso: máximo 2000'],
  ])('PUT /api/exercises/:id rechaza un número de %s mal escrito', async (_label, body, message) => {
    const user = await createUser();
    const { ex } = await seedRoutine(user._id);

    const res = await request('PUT', `/api/exercises/${ex.id}`, signSessionToken(user), body);

    expect(res.status).toBe(400);
    expect((await res.json()).message).toBe(message);
  });

  it('POST /api/progress rechaza un peso mal escrito', async () => {
    const user = await createUser();
    const id = () => new mongoose.Types.ObjectId().toString();

    const res = await request('POST', '/api/progress', signSessionToken(user), {
      routineId: id(),
      routineName: 'Fuerza',
      dayId: id(),
      dayName: 'Lunes',
      exerciseId: id(),
      exerciseName: 'Sentadilla',
      sets: 3,
      reps: 10,
      weight: 60000,
    });

    expect(res.status).toBe(400);
    expect((await res.json()).message).toBe('Peso: máximo 2000');
  });

  it('acepta números en el límite', async () => {
    const user = await createUser();
    const { ex } = await seedRoutine(user._id);

    const res = await request('PUT', `/api/exercises/${ex.id}`, signSessionToken(user), {
      sets: 100,
      reps: 1000,
      weight: 2000,
    });

    expect(res.status).toBe(200);
  });
});

describe('tamaño de las rutinas', () => {
  const day = (name: string, exercises = 1) => ({
    dayName: name,
    exercises: Array.from({ length: exercises }, () => exercise()),
  });

  it('acepta 60 días y 50 ejercicios por día', async () => {
    const user = await createUser();
    const days = [day('D1', 50), ...Array.from({ length: 59 }, (_, i) => day(`D${i + 2}`))];

    const res = await request('POST', '/api/routines', signSessionToken(user), { name: 'Plan', days });

    expect(res.status).toBe(201);
  });

  it.each([
    ['más de 60 días', { days: Array.from({ length: 61 }, (_, i) => day(`D${i}`)) }, 'Días: máximo 60'],
    ['más de 50 ejercicios en un día', { days: [day('Lunes', 51)] }, 'Ejercicios por día: máximo 50'],
  ])('POST /api/routines rechaza %s y no guarda nada', async (_label, body, message) => {
    const user = await createUser();

    const res = await request('POST', '/api/routines', signSessionToken(user), { name: 'Plan', ...body });

    expect(res.status).toBe(400);
    expect((await res.json()).message).toBe(message);
    expect(await Exercise.countDocuments()).toBe(0);
  });

  it('PUT /api/routines/:id rechaza más de 60 días', async () => {
    const user = await createUser();
    const routine = await Routine.create({ userId: user._id, name: 'Plan', days: [] });

    const res = await request('PUT', `/api/routines/${routine.id}`, signSessionToken(user), {
      routineData: { days: Array.from({ length: 61 }, (_, i) => day(`D${i}`)) },
    });

    expect(res.status).toBe(400);
    expect((await res.json()).message).toBe('Días: máximo 60');
  });

  it('POST /api/routines/:id/days no agrega un día 61', async () => {
    const user = await createUser();
    const days = await Day.insertMany(Array.from({ length: 60 }, (_, i) => ({ dayName: `D${i}`, exercises: [] })));
    const routine = await Routine.create({ userId: user._id, name: 'Plan', days: days.map((d) => d._id) });

    const res = await request('POST', `/api/routines/${routine.id}/days`, signSessionToken(user), day('Extra'));

    expect(res.status).toBe(400);
    expect((await res.json()).message).toBe('Días: máximo 60');
    expect(await Day.countDocuments()).toBe(60);
  });

  it('POST /api/days/:id/exercises no agrega un ejercicio 51', async () => {
    const user = await createUser();
    const exercises = await Exercise.insertMany(Array.from({ length: 50 }, () => exercise()));
    const lunes = await Day.create({ dayName: 'Lunes', exercises: exercises.map((e) => e._id) });
    await Routine.create({ userId: user._id, name: 'Plan', days: [lunes._id] });

    const res = await request('POST', `/api/days/${lunes.id}/exercises`, signSessionToken(user), exercise());

    expect(res.status).toBe(400);
    expect((await res.json()).message).toBe('Ejercicios por día: máximo 50');
    expect(await Exercise.countDocuments()).toBe(50);
  });
});

describe('máximos por cuenta', () => {
  const oid = () => new mongoose.Types.ObjectId();
  const progressBody = () => ({
    routineId: oid().toString(),
    routineName: 'Fuerza',
    dayId: oid().toString(),
    dayName: 'Lunes',
    exerciseId: oid().toString(),
    exerciseName: 'Sentadilla',
    sets: 3,
    reps: 10,
  });

  it('POST /api/routines no crea la rutina 101 de una cuenta', async () => {
    const user = await createUser();
    await Routine.insertMany(Array.from({ length: 99 }, (_, i) => ({ userId: user._id, name: `R${i}`, days: [] })));
    const token = signSessionToken(user);

    expect((await request('POST', '/api/routines', token, routineWith({}))).status).toBe(201);
    const res = await request('POST', '/api/routines', token, routineWith({}));

    expect(res.status).toBe(400);
    expect((await res.json()).message).toBe('Puedes tener como máximo 100 rutinas. Borra alguna para crear otra.');
    expect(await Routine.countDocuments({ userId: user._id })).toBe(100);
  });

  it('las rutinas de otra cuenta no cuentan', async () => {
    const user = await createUser();
    await Routine.insertMany(Array.from({ length: 100 }, (_, i) => ({ userId: oid(), name: `R${i}`, days: [] })));

    expect((await request('POST', '/api/routines', signSessionToken(user), routineWith({}))).status).toBe(201);
  });

  it('POST /api/progress no pasa de 20000 registros por cuenta', async () => {
    const user = await createUser();
    const base = { ...progressBody(), userId: user._id, repsUnit: 'count', weightUnit: 'kg', weight: 0 };
    await Progress.collection.insertMany(Array.from({ length: 19999 }, () => ({ ...base, date: new Date() })));
    const token = signSessionToken(user);
    const { day, ex } = await seedRoutine(user._id);
    const routine = await Routine.findOne({ userId: user._id }).lean();
    const owned = { ...progressBody(), routineId: String(routine!._id), dayId: day.id, exerciseId: ex.id };

    expect((await request('POST', '/api/progress', token, owned)).status).toBe(201);
    const res = await request('POST', '/api/progress', token, owned);

    expect(res.status).toBe(400);
    expect((await res.json()).message).toBe(
      'Llegaste al máximo de 20000 registros de progreso. Borra algunos antiguos para seguir registrando.'
    );
    expect(await Progress.countDocuments({ userId: user._id })).toBe(20000);
  }, 30000);
});
