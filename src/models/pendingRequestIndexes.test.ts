// Una sola solicitud pendiente por usuario, también con dos peticiones a la vez (doble toque, dos dispositivos).
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import AdminCoachRequest from './AdminCoachRequest';
import CoachRequest from './CoachRequest';
import User from './Users';
import { ensurePendingRequestIndexes } from './pendingRequestIndexes';
import { requestCoachService } from '../services/coachRequestService';
import { createCoachRequestService } from '../services/adminService';

let mongo: MongoMemoryServer;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
});
afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});
beforeEach(async () => {
  await mongoose.connection.db!.dropDatabase();
  vi.restoreAllMocks();
});

const createUser = async (name: string, role: 'user' | 'coach' = 'user') =>
  User.create({ username: name, email: `${name}@x.y`, password: await bcrypt.hash('x', 4), role });

describe('ensurePendingRequestIndexes', () => {
  it('dos solicitudes de coach simultáneas del mismo atleta: solo una queda pendiente', async () => {
    await ensurePendingRequestIndexes();
    const athlete = await createUser('ana');
    const [leo, mia] = await Promise.all([createUser('leo', 'coach'), createUser('mia', 'coach')]);

    const results = await Promise.all([
      requestCoachService(athlete.id, leo.id),
      requestCoachService(athlete.id, mia.id),
    ]);

    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toMatchObject({ status: 400, message: 'Ya tienes una solicitud pendiente' });
    expect(await CoachRequest.countDocuments({ userId: athlete._id, status: 'pending' })).toBe(1);
  });

  it('dos solicitudes simultáneas para ser coach: solo una queda pendiente', async () => {
    await ensurePendingRequestIndexes();
    const athlete = await createUser('ana');

    const results = await Promise.all([
      createCoachRequestService(athlete.id, 'Soy entrenadora'),
      createCoachRequestService(athlete.id, 'Soy entrenadora'),
    ]);

    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toMatchObject({ status: 400, message: 'Ya tienes una solicitud pendiente' });
    expect(await AdminCoachRequest.countDocuments({ userId: athlete._id, status: 'pending' })).toBe(1);
  });

  it('las solicitudes ya respondidas no cuentan: se puede volver a pedir', async () => {
    await ensurePendingRequestIndexes();
    const athlete = await createUser('ana');
    const coach = await createUser('leo', 'coach');
    await CoachRequest.create({ userId: athlete._id, coachId: coach._id, status: 'rejected' });
    await AdminCoachRequest.create({ userId: athlete._id, message: 'Antes', status: 'rejected' });

    expect((await requestCoachService(athlete.id, coach.id)).ok).toBe(true);
    expect((await createCoachRequestService(athlete.id, 'Otra vez')).ok).toBe(true);
  });

  it('si ya hay duplicados no rompe el arranque: lo registra y la app sigue como antes', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const athlete = await createUser('ana');
    const coach = await createUser('leo', 'coach');
    await CoachRequest.create([
      { userId: athlete._id, coachId: coach._id, status: 'pending' },
      { userId: athlete._id, coachId: coach._id, status: 'pending' },
    ]);

    await expect(ensurePendingRequestIndexes()).resolves.toBeUndefined();

    expect(error).toHaveBeenCalledWith(expect.stringContaining('CoachRequest'), expect.anything());
    // El otro índice sí se crea.
    const adminIndexes = await AdminCoachRequest.collection.indexes();
    expect(adminIndexes.some((i) => i.name === 'unique_pending_per_user')).toBe(true);
  });
});
