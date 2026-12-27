import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import AdminCoachRequest from '../models/AdminCoachRequest';
import AiUsage from '../models/AiUsage';
import AppFeedback from '../models/AppFeedback';
import ChallengeEnrollment from '../models/ChallengeEnrollment';
import HandsFreeUser from '../models/HandsFreeUser';
import ChatBotUsage from '../models/ChatBotUsage';
import StarterGraduation from '../models/StarterGraduation';
import CoachRequest from '../models/CoachRequest';
import Day from '../models/Day';
import Exercise from '../models/Exercise';
import Progress from '../models/Progress';
import Routine from '../models/Routine';
import User from '../models/Users';

vi.stubEnv('GOOGLE_CLIENT_IDS', 'web-client.apps.googleusercontent.com');
const verifyGoogleIdToken = vi.fn();
vi.mock('../utils/googleIdToken', () => ({
  verifyGoogleIdToken: (...args: unknown[]) => verifyGoogleIdToken(...args),
}));

const { deleteAccountService } = await import('./accountService');
const { createRoutineWithRelations } = await import('./routineService');
const { deleteAccountSchema } = await import('../validators/profileValidators');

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
  await Promise.all(
    [
      AdminCoachRequest,
      AiUsage,
      AppFeedback,
      ChallengeEnrollment,
      ChatBotUsage,
      CoachRequest,
      HandsFreeUser,
      Day,
      Exercise,
      Progress,
      Routine,
      User,
    ].map((model) => (model as unknown as mongoose.Model<unknown>).deleteMany({}))
  );
});

const PASSWORD = 'secreta-123';

async function createUser(username: string, role: 'user' | 'coach' | 'admin' = 'user', extra = {}) {
  return User.create({
    username,
    email: `${username}@correo.com`,
    password: await bcrypt.hash(PASSWORD, 4),
    role,
    ...extra,
  });
}

async function routineFor(userId: string, extra: { couchId?: string } = {}) {
  return createRoutineWithRelations({
    userId,
    ...extra,
    name: 'Rutina',
    days: [{ dayName: 'Día 1', exercises: [{ name: 'Sentadilla' }] }],
  });
}

const progressFor = (userId: unknown, routineId: string) =>
  Progress.create({
    userId,
    routineId,
    routineName: 'R',
    dayId: new mongoose.Types.ObjectId(),
    dayName: 'D',
    exerciseId: new mongoose.Types.ObjectId(),
    exerciseName: 'E',
    sets: 3,
    reps: 10,
    completed: true,
  });

describe('deleteAccountService', () => {
  it('con la contraseña correcta borra la cuenta y todos sus datos, sin tocar los de otros', async () => {
    const ana = await createUser('ana');
    const otro = await createUser('otro');
    const coach = await createUser('coach', 'coach');
    const anaRoutine = await routineFor(ana.id);
    const otherRoutine = await routineFor(otro.id);
    await progressFor(ana._id, anaRoutine);
    await progressFor(otro._id, otherRoutine);
    await AiUsage.create({ userId: ana._id, month: '2026-12', counts: { chatbot: 2 } });
    await AppFeedback.create({ userId: ana._id, category: 'idea', message: 'Una idea para la app' });
    await ChallengeEnrollment.create({ userId: ana._id, startedAt: new Date() });
    await ChatBotUsage.create({ userId: ana._id, windowStart: new Date(), count: 3 });
    await HandsFreeUser.create({ userId: ana._id, firstUsedAt: new Date(), lastUsedAt: new Date(), sessions: 2 });
    await StarterGraduation.create({ userId: ana._id, starterRoutineId: new mongoose.Types.ObjectId(), mode: 'ai' });
    await CoachRequest.create({ userId: ana._id, coachId: coach._id, status: 'pending' });
    await AdminCoachRequest.create({ userId: ana._id, message: 'Quiero ser coach', status: 'pending' });

    expect(await deleteAccountService(ana.id, { password: PASSWORD })).toEqual({ ok: true, data: { deleted: true } });

    expect(await User.exists({ _id: ana._id })).toBeNull();
    expect(await Routine.countDocuments({ userId: ana._id })).toBe(0);
    expect(await Day.countDocuments()).toBe(1);
    expect(await Exercise.countDocuments()).toBe(1);
    expect(await Progress.countDocuments({ userId: ana._id })).toBe(0);
    expect(await AiUsage.countDocuments({ userId: ana._id })).toBe(0);
    expect(await AppFeedback.countDocuments({ userId: ana._id })).toBe(0);
    expect(await ChallengeEnrollment.countDocuments({ userId: ana._id })).toBe(0);
    expect(await ChatBotUsage.countDocuments({ userId: ana._id })).toBe(0);
    expect(await HandsFreeUser.countDocuments({ userId: ana._id })).toBe(0);
    expect(await StarterGraduation.countDocuments({ userId: ana._id })).toBe(0);
    expect(await CoachRequest.countDocuments({ userId: ana._id })).toBe(0);
    expect(await AdminCoachRequest.countDocuments({ userId: ana._id })).toBe(0);

    expect(await User.exists({ _id: otro._id })).not.toBeNull();
    expect(await Routine.exists({ _id: otherRoutine })).not.toBeNull();
    expect(await Progress.countDocuments({ userId: otro._id })).toBe(1);
  });

  it('con una contraseña incorrecta no borra nada', async () => {
    const ana = await createUser('ana');
    await routineFor(ana.id);

    expect(await deleteAccountService(ana.id, { password: 'otra-cosa' })).toEqual({
      ok: false,
      status: 400,
      message: 'La contraseña es incorrecta',
    });
    expect(await User.exists({ _id: ana._id })).not.toBeNull();
    expect(await Routine.countDocuments({ userId: ana._id })).toBe(1);
  });

  it('si un coach borra su cuenta, sus clientes quedan libres y conservan las rutinas que les asignó', async () => {
    const coach = await createUser('coach', 'coach');
    const client = await createUser('cliente', 'user', {
      coachId: coach._id,
      coachNotes: { coachId: coach._id, text: 'Nota privada' },
    });
    const assigned = await routineFor(client.id, { couchId: coach.id });
    await Routine.updateOne({ _id: assigned }, { coachMessage: 'Vamos' });
    await CoachRequest.create({ userId: (await createUser('nuevo'))._id, coachId: coach._id, status: 'pending' });

    expect((await deleteAccountService(coach.id, { password: PASSWORD })).ok).toBe(true);

    const freed = await User.findById(client._id).select('+coachNotes').lean();
    expect(freed?.coachId).toBeUndefined();
    expect(freed?.coachNotes).toBeUndefined();
    const routine = await Routine.findById(assigned).lean();
    expect(routine).not.toBeNull();
    expect(routine?.couchId).toBeUndefined();
    expect(routine?.coachMessage).toBeUndefined();
    expect(await CoachRequest.countDocuments({ coachId: coach._id })).toBe(0);
  });

  it('el único admin no puede borrar su cuenta', async () => {
    const admin = await createUser('admin', 'admin');
    expect(await deleteAccountService(admin.id, { password: PASSWORD })).toMatchObject({ ok: false, status: 409 });
    expect(await User.exists({ _id: admin._id })).not.toBeNull();

    await createUser('admin2', 'admin');
    expect((await deleteAccountService(admin.id, { password: PASSWORD })).ok).toBe(true);
  });

  it('una cuenta que ya no existe responde 404', async () => {
    expect(await deleteAccountService(new mongoose.Types.ObjectId().toString(), { password: PASSWORD })).toMatchObject({
      ok: false,
      status: 404,
    });
  });

  describe('confirmando con Google (cuentas creadas con Google no conocen su contraseña)', () => {
    beforeEach(() => verifyGoogleIdToken.mockReset());

    it('con un token de Google del mismo correo borra la cuenta', async () => {
      const ana = await createUser('ana');
      await routineFor(ana.id);
      verifyGoogleIdToken.mockResolvedValue({ email: 'ANA@correo.com', emailVerified: true, name: 'Ana' });

      expect(await deleteAccountService(ana.id, { googleIdToken: 'id-token' })).toEqual({
        ok: true,
        data: { deleted: true },
      });
      expect(verifyGoogleIdToken).toHaveBeenCalledWith('id-token', ['web-client.apps.googleusercontent.com']);
      expect(await User.exists({ _id: ana._id })).toBeNull();
      expect(await Routine.countDocuments({ userId: ana._id })).toBe(0);
    });

    it('con un token de otro correo no borra nada', async () => {
      const ana = await createUser('ana');
      verifyGoogleIdToken.mockResolvedValue({ email: 'otra@gmail.com', emailVerified: true, name: 'Otra' });

      expect(await deleteAccountService(ana.id, { googleIdToken: 'id-token' })).toEqual({
        ok: false,
        status: 400,
        message: 'Esa cuenta de Google no es la de este usuario',
      });
      expect(await User.exists({ _id: ana._id })).not.toBeNull();
    });

    it('con un token inválido o un correo sin verificar no borra nada', async () => {
      const ana = await createUser('ana');
      verifyGoogleIdToken.mockResolvedValueOnce(null);
      expect(await deleteAccountService(ana.id, { googleIdToken: 'malo' })).toMatchObject({ ok: false, status: 401 });
      verifyGoogleIdToken.mockResolvedValueOnce({ email: 'ana@correo.com', emailVerified: false, name: 'Ana' });
      expect(await deleteAccountService(ana.id, { googleIdToken: 'id-token' })).toMatchObject({
        ok: false,
        status: 401,
      });
      expect(await User.exists({ _id: ana._id })).not.toBeNull();
    });
  });
});

describe('deleteAccountSchema', () => {
  it('acepta la contraseña o un token de Google', () => {
    expect(deleteAccountSchema.parse({ password: 'x' })).toEqual({ password: 'x' });
    expect(deleteAccountSchema.parse({ googleIdToken: 't' })).toEqual({ googleIdToken: 't' });
  });

  it('sin ninguno pide la contraseña', () => {
    const result = deleteAccountSchema.safeParse({});
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe('Escribe tu contraseña para confirmar');
    expect(deleteAccountSchema.safeParse({ password: '' }).success).toBe(false);
  });

  it('rechaza tokens enormes', () => {
    expect(deleteAccountSchema.safeParse({ googleIdToken: 'x'.repeat(5000) }).success).toBe(false);
  });
});
