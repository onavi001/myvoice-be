// La actividad de los clientes que ve el coach se cuenta por días del coach, no del servidor (UTC en Vercel).
import bcrypt from 'bcryptjs';
import express from 'express';
import type { Server } from 'http';
import type { AddressInfo } from 'net';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import Progress from '../models/Progress';
import User from '../models/Users';
import '../models/Routine';
import { listClientsService } from './coachService';
import { parseTimezoneOffset } from '../utils/userDay';
import { signSessionToken } from '../utils/sessionToken';
import clientRoutes from '../routes/clientRoutes';

const MEXICO = 360; // getTimezoneOffset() en Ciudad de México (UTC-6)

let mongo: MongoMemoryServer;
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  const app = express();
  app.use('/api/clients', clientRoutes);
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
afterEach(() => {
  vi.useRealTimers();
});

async function clientWithSessions(dates: string[]) {
  const coach = await User.create({
    username: 'coach',
    email: 'coach@x.y',
    password: await bcrypt.hash('x', 4),
    role: 'coach',
  });
  const client = await User.create({
    username: 'ana',
    email: 'ana@x.y',
    password: await bcrypt.hash('x', 4),
    coachId: coach._id,
  });
  const ids = {
    routineId: new mongoose.Types.ObjectId(),
    dayId: new mongoose.Types.ObjectId(),
    exerciseId: new mongoose.Types.ObjectId(),
  };
  for (const date of dates) {
    await Progress.create({
      ...ids,
      userId: client._id,
      routineName: 'R',
      dayName: 'D',
      exerciseName: 'E',
      sets: 1,
      reps: 1,
      completed: true,
      date: new Date(date),
    });
  }
  return coach;
}

async function activity(coachId: string, timezoneOffset?: number) {
  const result = await listClientsService(coachId, timezoneOffset);
  return (result as { data: Array<{ activity: Record<string, unknown> }> }).data[0].activity;
}

describe('actividad de los clientes · día del coach', () => {
  it('cuenta los días de la semana y los días desde la última sesión en la hora de México', async () => {
    // Lunes 14 a las 20:00 y martes 15 a las 07:00 en México: el mismo día en UTC (martes 15).
    const coach = await clientWithSessions(['2026-12-15T02:00:00Z', '2026-12-15T13:00:00Z']);
    vi.useFakeTimers({ toFake: ['Date'] });
    // Miércoles 16 a las 08:00 en México.
    vi.setSystemTime(new Date('2026-12-16T14:00:00Z'));

    expect(await activity(coach.id, MEXICO)).toMatchObject({ weekTrainingDays: 2, daysSinceLastSession: 1 });
  });

  it('lo del domingo por la noche cuenta para la semana que termina, no para la siguiente', async () => {
    // Domingo 13 a las 20:00 en México (lunes 14 en UTC).
    const coach = await clientWithSessions(['2026-12-14T02:00:00Z']);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-14T15:00:00Z')); // lunes 14, 09:00 en México

    expect(await activity(coach.id, MEXICO)).toMatchObject({ weekTrainingDays: 0, daysSinceLastSession: 1 });
  });

  it('lo de anoche es "ayer" aunque no hayan pasado 24 horas', async () => {
    // Martes 15 a las 21:00 en México; ahora es miércoles 16 a las 08:00.
    const coach = await clientWithSessions(['2026-12-16T03:00:00Z']);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-16T14:00:00Z'));

    expect(await activity(coach.id, MEXICO)).toMatchObject({ daysSinceLastSession: 1, weekTrainingDays: 1 });
  });
});

describe('actividad de los clientes · fechas futuras', () => {
  it('una sesión registrada con fecha futura cuenta como de hoy, no como "hace -1 días"', async () => {
    const coach = await clientWithSessions(['2026-12-18T15:00:00Z']);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-16T14:00:00Z'));

    expect(await activity(coach.id, MEXICO)).toMatchObject({ daysSinceLastSession: 0 });
  });
});

describe('GET /api/clients', () => {
  it('usa el desfase que la app manda en la URL', async () => {
    const coach = await clientWithSessions(['2026-12-15T02:00:00Z', '2026-12-15T13:00:00Z']);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-16T14:00:00Z'));

    const res = await fetch(`${baseUrl}/api/clients?timezoneOffset=${MEXICO}`, {
      headers: { Authorization: `Bearer ${signSessionToken(coach)}` },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: Array<{ activity: Record<string, unknown> }> };
    expect(body.data[0].activity).toMatchObject({ weekTrainingDays: 2, daysSinceLastSession: 1 });
  });
});

describe('parseTimezoneOffset', () => {
  it('acepta el desfase en minutos, también como texto de la URL', () => {
    expect(parseTimezoneOffset(360)).toBe(360);
    expect(parseTimezoneOffset('360')).toBe(360);
    expect(parseTimezoneOffset('-60')).toBe(-60);
    expect(parseTimezoneOffset(-840)).toBe(-840);
    expect(parseTimezoneOffset(720)).toBe(720);
  });

  it('descarta valores que no son un desfase real', () => {
    for (const value of [undefined, null, '', 'abc', '1.5', '360.0', ' 360', 1.5, 721, -841, ['360'], Number.NaN]) {
      expect(parseTimezoneOffset(value), String(value)).toBeUndefined();
    }
  });
});
