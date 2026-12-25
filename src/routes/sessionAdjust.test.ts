// "Ajusta mi sesión de hoy": propuesta de la IA, aplicar solo por hoy y volver a la rutina original.
import express from 'express';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/groqService', () => ({ requestGroqJson: vi.fn(), requestGroqJsonWithVision: vi.fn() }));
const { requestGroqJson } = await import('../services/groqService');

const { default: Day } = await import('../models/Day');
const { default: Exercise } = await import('../models/Exercise');
const { default: Routine } = await import('../models/Routine');
const { default: User } = await import('../models/Users');
const { default: AiUsage } = await import('../models/AiUsage');
const { default: Video } = await import('../models/Video');
const { signSessionToken } = await import('../utils/sessionToken');
const { default: dayRoutes } = await import('./dayRoutes');
const { listRoutinesForUser } = await import('../services/routineService');
const { estimateSessionSeconds, fitPlanToMinutes, parseAdjustProposal } =
  await import('../services/sessionAdjustService');

let mongo: MongoMemoryServer;
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  const app = express();
  app.use(express.json());
  app.use('/api/days', dayRoutes);
  server = app.listen(0);
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.close();
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  vi.mocked(requestGroqJson).mockReset().mockResolvedValue(null);
  await Promise.all(
    [User, Routine, Day, Exercise, AiUsage, Video].map((model) => (model as mongoose.Model<unknown>).deleteMany({}))
  );
});

const createUser = async (name: string, role = 'user') =>
  User.create({ username: name, email: `${name}@x.y`, password: await bcrypt.hash('secreta', 4), role });

const request = async (path: string, token: string, body?: unknown) => {
  const res = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body ?? {}),
  });
  return { status: res.status, body: (await res.json()) as { data: any; error: unknown; message: string } };
};

async function createRoutine(ownerId: mongoose.Types.ObjectId, couchId?: mongoose.Types.ObjectId) {
  const video = await Video.create({ url: 'https://youtu.be/x', isCurrent: true });
  const squat = await Exercise.create({
    name: 'Sentadilla con barra',
    muscleGroup: ['Piernas'],
    sets: 4,
    reps: 8,
    weight: 80,
    rest: '120',
    tips: ['Espalda recta'],
    notes: 'Rodilla sensible',
    videos: [video._id],
  });
  const press = await Exercise.create({
    name: 'Press banca',
    muscleGroup: ['Pecho'],
    sets: 4,
    reps: 10,
    weight: 60,
    rest: '90',
  });
  const plank = await Exercise.create({
    name: 'Plancha',
    muscleGroup: ['Core'],
    sets: 3,
    reps: 45,
    repsUnit: 'seconds',
    rest: '60',
  });
  const day = await Day.create({ dayName: 'Lunes', exercises: [squat._id, press._id, plank._id] });
  await Routine.create({ userId: ownerId, couchId, name: 'Fuerza', days: [day._id] });
  return { day, squat, press, plank, video };
}

const aiAnswer = (value: unknown) => vi.mocked(requestGroqJson).mockResolvedValue(JSON.stringify(value));
const endOfToday = () => new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString();

describe('POST /api/days/:id/adjust', () => {
  it('devuelve la propuesta de la IA sin cambiar la rutina y cuenta un uso', async () => {
    const ana = await createUser('ana');
    const { day, squat } = await createRoutine(ana._id);
    aiAnswer({
      summary: 'Sin cargar la rodilla',
      exercises: [
        {
          n: 1,
          action: 'replace',
          name: 'Puente de glúteos',
          sets: 3,
          reps: 12,
          weight: 0,
          rest: '60',
          muscleGroup: ['Glúteos'],
          tips: ['Aprieta arriba'],
          why: 'Evita flexionar la rodilla con carga',
        },
        { n: 2, action: 'keep' },
        { n: 3, action: 'modify', sets: 3, reps: 45, repsUnit: 'seconds', rest: '60' },
      ],
    });

    const res = await request(`/api/days/${day.id}/adjust`, signSessionToken(ana), { pain: ['rodilla'] });
    expect(res.status).toBe(200);
    expect(res.body.data.source).toBe('ai');
    expect(res.body.data.summary).toBe('Sin cargar la rodilla');
    // La plancha quedó igual: no es un cambio.
    expect(res.body.data.changes).toHaveLength(1);
    expect(res.body.data.changes[0]).toMatchObject({
      exerciseId: squat.id,
      action: 'replace',
      why: 'Evita flexionar la rodilla con carga',
      before: { name: 'Sentadilla con barra', sets: 4, reps: 8, weight: 80 },
      after: { name: 'Puente de glúteos', sets: 3, reps: 12, weight: 0, muscleGroup: ['Glúteos'] },
    });
    expect(vi.mocked(requestGroqJson).mock.calls[0][0]).toContain('rodilla');
    expect((await Exercise.findById(squat.id).lean())?.name).toBe('Sentadilla con barra');
    expect((await AiUsage.findOne({ userId: ana._id }).lean())?.counts?.aiAdjustSession).toBe(1);
  });

  it('pide al menos un motivo', async () => {
    const ana = await createUser('ana');
    const { day } = await createRoutine(ana._id);
    const res = await request(`/api/days/${day.id}/adjust`, signSessionToken(ana), {});
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Elige al menos un motivo para ajustar la sesión');
  });

  it('sin IA recorta el tiempo con reglas y respeta los minutos', async () => {
    const ana = await createUser('ana');
    const { day } = await createRoutine(ana._id);
    const res = await request(`/api/days/${day.id}/adjust`, signSessionToken(ana), { minutes: 20 });
    expect(res.status).toBe(200);
    expect(res.body.data.source).toBe('rules');
    const changed = new Map(
      res.body.data.changes.map((c: { exerciseId: string; after: unknown }) => [c.exerciseId, c.after])
    );
    expect(changed.size).toBeGreaterThan(0);
    const saved = await Exercise.find({ _id: { $in: (await Day.findById(day.id).lean())!.exercises } }).lean();
    const plan = saved.map(
      (ex) =>
        (changed.get(ex._id.toString()) as never) ?? {
          ...ex,
          tips: ex.tips ?? [],
          muscleGroup: ex.muscleGroup ?? [],
        }
    );
    expect(plan).toHaveLength(3);
    expect(estimateSessionSeconds(plan)).toBeLessThanOrEqual(20 * 60);
  });

  it('sin IA no inventa ajustes por dolor o equipo y devuelve la cuota', async () => {
    const ana = await createUser('ana');
    const { day } = await createRoutine(ana._id);
    const res = await request(`/api/days/${day.id}/adjust`, signSessionToken(ana), { equipment: 'sin equipo' });
    expect(res.status).toBe(503);
    await vi.waitFor(async () =>
      expect((await AiUsage.findOne({ userId: ana._id }).lean())?.counts?.aiAdjustSession ?? 0).toBe(0)
    );
  });

  it('descarta un reemplazo que repite otro ejercicio del día', async () => {
    const ana = await createUser('ana');
    const { day } = await createRoutine(ana._id);
    aiAnswer({ summary: 'x', exercises: [{ n: 1, action: 'replace', name: 'Press banca', sets: 3, reps: 10 }] });
    const res = await request(`/api/days/${day.id}/adjust`, signSessionToken(ana), { busy: 'rack' });
    expect(res.body.data.changes).toEqual([]);
  });

  it('no deja ajustar un día ajeno ni la rutina que diseñó el coach', async () => {
    const ana = await createUser('ana');
    const bea = await createUser('bea');
    const { day } = await createRoutine(ana._id);
    expect((await request(`/api/days/${day.id}/adjust`, signSessionToken(bea), { minutes: 30 })).status).toBe(403);

    const coach = await createUser('coach', 'coach');
    const client = await createUser('cli');
    const assigned = await createRoutine(client._id, coach._id);
    const res = await request(`/api/days/${assigned.day.id}/adjust`, signSessionToken(client), { minutes: 30 });
    expect(res.status).toBe(403);
    expect(res.body.message).toContain('coach');
  });

  it('al llegar al límite mensual responde 429', async () => {
    const ana = await createUser('ana');
    const { day } = await createRoutine(ana._id);
    const month = `${new Date().getUTCFullYear()}-${String(new Date().getUTCMonth() + 1).padStart(2, '0')}`;
    await AiUsage.create({ userId: ana._id, month, counts: { aiAdjustSession: 10 } });
    const res = await request(`/api/days/${day.id}/adjust`, signSessionToken(ana), { minutes: 30 });
    expect(res.status).toBe(429);
    expect(res.body.error).toBe('AI_QUOTA_EXCEEDED');
  });
});

describe('aplicar y restaurar', () => {
  const replaceSquat = (exerciseId: string) => ({
    exerciseId,
    action: 'replace',
    after: {
      name: 'Puente de glúteos',
      sets: 3,
      reps: 12,
      repsUnit: 'count',
      weight: 0,
      weightUnit: 'kg',
      rest: '60',
      tips: ['Aprieta arriba'],
      muscleGroup: ['Glúteos'],
    },
  });

  it('aplica los cambios por hoy y "volver a la original" deja todo como estaba', async () => {
    const ana = await createUser('ana');
    const token = signSessionToken(ana);
    const { day, squat, press, video } = await createRoutine(ana._id);
    const modifyPress = {
      exerciseId: press.id,
      action: 'modify',
      after: {
        name: 'Press banca',
        sets: 2,
        reps: 10,
        repsUnit: 'count',
        weight: 60,
        weightUnit: 'kg',
        rest: '60',
        tips: [],
        muscleGroup: ['Pecho'],
      },
    };

    const applied = await request(`/api/days/${day.id}/adjust/apply`, token, {
      summary: 'Sin rodilla',
      expiresAt: endOfToday(),
      changes: [replaceSquat(squat.id), modifyPress],
    });
    expect(applied.status).toBe(200);
    expect(applied.body.data.adjustment.summary).toBe('Sin rodilla');
    const [first, second] = applied.body.data.exercises;
    expect(first).toMatchObject({ _id: squat.id, name: 'Puente de glúteos', sets: 3, notes: '', videos: [] });
    expect(second).toMatchObject({ name: 'Press banca', sets: 2, rest: '60' });

    const restored = await request(`/api/days/${day.id}/adjust/restore`, token);
    expect(restored.status).toBe(200);
    expect(restored.body.data.adjustment).toBeUndefined();
    const squatNow = await Exercise.findById(squat.id).lean();
    expect(squatNow).toMatchObject({
      name: 'Sentadilla con barra',
      sets: 4,
      reps: 8,
      weight: 80,
      rest: '120',
      notes: 'Rodilla sensible',
    });
    expect(squatNow?.videos.map(String)).toEqual([video.id]);
    expect(await Exercise.findById(press.id).lean()).toMatchObject({ sets: 4, rest: '90' });
  });

  it('un segundo ajuste el mismo día conserva cómo estaba antes del primero', async () => {
    const ana = await createUser('ana');
    const token = signSessionToken(ana);
    const { day, squat } = await createRoutine(ana._id);
    await request(`/api/days/${day.id}/adjust/apply`, token, {
      summary: '1',
      expiresAt: endOfToday(),
      changes: [replaceSquat(squat.id)],
    });
    const again = replaceSquat(squat.id);
    again.after.name = 'Hip thrust';
    await request(`/api/days/${day.id}/adjust/apply`, token, {
      summary: '2',
      expiresAt: endOfToday(),
      changes: [again],
    });
    await request(`/api/days/${day.id}/adjust/restore`, token);
    expect((await Exercise.findById(squat.id).lean())?.name).toBe('Sentadilla con barra');
  });

  it('vuelve sola a la rutina original cuando pasa el día', async () => {
    const ana = await createUser('ana');
    const token = signSessionToken(ana);
    const { day, squat } = await createRoutine(ana._id);
    await request(`/api/days/${day.id}/adjust/apply`, token, {
      summary: 'hoy',
      expiresAt: endOfToday(),
      changes: [replaceSquat(squat.id)],
    });
    await Day.updateOne({ _id: day.id }, { $set: { 'adjustment.expiresAt': new Date(Date.now() - 1000) } });

    const [routine] = await listRoutinesForUser(ana.id);
    const exercises = (routine.days[0] as unknown as { exercises: { name: string }[]; adjustment?: unknown }).exercises;
    expect(exercises[0].name).toBe('Sentadilla con barra');
    expect((await Day.findById(day.id).lean())?.adjustment).toBeUndefined();
  });

  it('rechaza un vencimiento fuera de hoy, ejercicios de otro día y días ajenos', async () => {
    const ana = await createUser('ana');
    const token = signSessionToken(ana);
    const { day, squat } = await createRoutine(ana._id);
    const other = await createRoutine(ana._id);
    const late = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
    expect(
      (
        await request(`/api/days/${day.id}/adjust/apply`, token, {
          summary: '',
          expiresAt: late,
          changes: [replaceSquat(squat.id)],
        })
      ).status
    ).toBe(400);
    expect(
      (
        await request(`/api/days/${day.id}/adjust/apply`, token, {
          summary: '',
          expiresAt: endOfToday(),
          changes: [replaceSquat(other.squat.id)],
        })
      ).status
    ).toBe(400);
    const bea = signSessionToken(await createUser('bea'));
    expect(
      (
        await request(`/api/days/${day.id}/adjust/apply`, bea, {
          summary: '',
          expiresAt: endOfToday(),
          changes: [replaceSquat(squat.id)],
        })
      ).status
    ).toBe(403);
    expect((await request(`/api/days/${day.id}/adjust/restore`, bea)).status).toBe(403);
  });
});

describe('reglas de tiempo', () => {
  const ex = (sets: number, rest: string) => ({
    name: `E${sets}${rest}`,
    sets,
    reps: 10,
    repsUnit: 'count' as const,
    weight: 0,
    weightUnit: 'kg' as const,
    rest,
    tips: [],
    muscleGroup: [],
  });

  it('acorta descansos y luego series hasta caber, sin quitar ejercicios', () => {
    const plan = [ex(5, '120'), ex(4, '90'), ex(3, '90'), ex(3, '60')];
    const fitted = fitPlanToMinutes(plan, 25);
    expect(fitted).toHaveLength(4);
    expect(estimateSessionSeconds(fitted)).toBeLessThanOrEqual(25 * 60);
    expect(fitted.every((e) => Number(e.rest) <= 60)).toBe(true);
    expect(fitted.every((e) => e.sets >= 1)).toBe(true);
  });

  it('no toca una sesión que ya cabe', () => {
    const plan = [ex(3, '60')];
    expect(fitPlanToMinutes(plan, 60)).toEqual(plan);
  });

  it('ignora respuestas de la IA que no son JSON o hablan de ejercicios que no existen', () => {
    const exercises = [{ _id: new mongoose.Types.ObjectId(), name: 'Remo', sets: 3, reps: 10 }];
    expect(parseAdjustProposal('no sé', exercises)).toBeNull();
    expect(
      parseAdjustProposal(JSON.stringify({ exercises: [{ n: 7, action: 'modify', sets: 1 }] }), exercises)
    ).toEqual({
      summary: '',
      changes: [],
    });
  });
});
