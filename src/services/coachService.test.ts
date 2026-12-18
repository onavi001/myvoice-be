// Flujo completo de coach contra Mongo en memoria. Fija el comportamiento antes de dividir coachService.
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import CoachRequest from '../models/CoachRequest';
import Day from '../models/Day';
import Exercise from '../models/Exercise';
import Progress from '../models/Progress';
import Routine from '../models/Routine';
import User from '../models/Users';
import Video from '../models/Video';
import {
  acceptCoachRequestService,
  assignClientRoutineService,
  getClientProfileService,
  getCoachByCodeService,
  getCoachProfileService,
  getCoachRequestsService,
  getMyCoachOverviewService,
  leaveCoachService,
  listClientsService,
  listCoachesService,
  markAssignmentSeenService,
  rejectCoachRequestService,
  removeClientService,
  requestCoachByCodeService,
  requestCoachService,
  updateClientProfileService,
} from './coachService';
import { createRoutineWithRelations } from './routineService';
import { getProfileService } from './profileService';
import { verifyAuthToken } from './authService';
import { signSessionToken } from '../utils/sessionToken';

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
    [User, CoachRequest, Routine, Day, Exercise, Progress].map((model) =>
      (model as mongoose.Model<unknown>).deleteMany({})
    )
  );
});

const createUser = async (name: string, role: 'user' | 'coach' = 'user') =>
  User.create({ username: name, email: `${name}@x.y`, password: await bcrypt.hash('x', 4), role, bio: `bio ${name}` });

async function linkedPair() {
  const coach = await createUser('coach', 'coach');
  const client = await createUser('cliente');
  await requestCoachService(client.id, coach.id);
  await acceptCoachRequestService(coach.id, client.id);
  return { coach, client };
}

async function coachRoutine(coachId: string) {
  return createRoutineWithRelations({
    userId: coachId,
    name: 'Fuerza base',
    days: [{ dayName: 'Día 1', exercises: [{ name: 'Sentadilla', sets: 5, reps: 5 }] }],
  });
}

describe('solicitudes', () => {
  it('lista coaches con datos públicos', async () => {
    await createUser('coach', 'coach');
    await createUser('ana');
    const result = await listCoachesService();
    expect(result).toEqual({ ok: true, data: [expect.objectContaining({ username: 'coach', bio: 'bio coach' })] });
    expect(JSON.stringify(result)).not.toContain('@x.y');
  });

  it('un usuario solicita coach una sola vez y el coach la ve', async () => {
    const coach = await createUser('coach', 'coach');
    const client = await createUser('cliente');

    expect((await requestCoachService(client.id, coach.id)).ok).toBe(true);
    expect(await requestCoachService(client.id, coach.id)).toMatchObject({ ok: false, status: 400 });

    const requests = await getCoachRequestsService(coach.id);
    expect(requests.ok && requests.data).toHaveLength(1);
    expect(await getCoachRequestsService(client.id)).toMatchObject({ ok: false, status: 403 });
  });

  it('solo los usuarios pueden pedir coach y el destino debe ser coach', async () => {
    const coach = await createUser('coach', 'coach');
    const other = await createUser('otro');
    expect(await requestCoachService(coach.id, coach.id)).toMatchObject({ ok: false, status: 403 });
    expect(await requestCoachService(other.id, other.id)).toMatchObject({ ok: false, status: 404 });
  });

  it('código de coach: vista previa y solicitud', async () => {
    const coach = await createUser('coach', 'coach');
    const client = await createUser('cliente');
    const profile = await getCoachProfileService(coach.id);
    const code = (profile as { data: { coachCode: string } }).data.coachCode;

    const preview = await getCoachByCodeService(code.toLowerCase());
    expect(preview).toMatchObject({ ok: true, data: { username: 'coach', acceptingClients: true, clientCount: 0 } });
    expect((await requestCoachByCodeService(client.id, ` ${code} `)).ok).toBe(true);
    expect(await getCoachByCodeService('NOEXISTE')).toMatchObject({ ok: false, status: 404 });
  });

  it('aceptar vincula al cliente y rechaza sus otras solicitudes; rechazar no vincula', async () => {
    const { coach, client } = await linkedPair();
    expect(String((await User.findById(client._id).lean())!.coachId)).toBe(coach.id);

    const coach2 = await createUser('coach2', 'coach');
    const other = await createUser('otro');
    await requestCoachService(other.id, coach2.id);
    expect((await rejectCoachRequestService(coach2.id, other.id)).ok).toBe(true);
    expect((await User.findById(other._id).lean())!.coachId).toBeUndefined();
    expect(await acceptCoachRequestService(coach2.id, other.id)).toMatchObject({ ok: false, status: 404 });
  });
});

describe('vista del coach', () => {
  it('lista clientes con rutinas asignadas y actividad de la semana', async () => {
    const { coach, client } = await linkedPair();
    await assignClientRoutineService(coach.id, client.id, await coachRoutine(coach.id), 'Para ti');
    const base = { routineName: 'R', dayName: 'D', exerciseName: 'E', sets: 1, reps: 1, completed: true };
    const ids = {
      routineId: new mongoose.Types.ObjectId(),
      dayId: new mongoose.Types.ObjectId(),
      exerciseId: new mongoose.Types.ObjectId(),
    };
    await Progress.create({ ...base, ...ids, userId: client._id, date: new Date() });

    const result = await listClientsService(coach.id);
    expect(result.ok).toBe(true);
    const [row] = (result as { data: Array<Record<string, unknown>> }).data;
    expect(row).toMatchObject({ _id: client.id, username: 'cliente', assignedRoutineCount: 1 });
    expect(row.activity).toMatchObject({ daysSinceLastSession: 0, weekTrainingDays: 1 });
    expect(row).not.toHaveProperty('email');
  });

  it('la copia asignada conserva los videos que eligió el coach', async () => {
    const { coach, client } = await linkedPair();
    const video = await Video.create({ url: 'https://www.youtube.com/embed/aaaaaaaaaaa', isCurrent: true });
    const sourceId = await createRoutineWithRelations({
      userId: coach.id,
      name: 'Con videos',
      days: [{ dayName: 'Día 1', exercises: [{ name: 'Sentadilla', videos: [video.id] }] }],
    });

    await assignClientRoutineService(coach.id, client.id, sourceId, 'Para ti');

    const copy = await Routine.findOne({ userId: client._id }).lean();
    const day = await Day.findById(copy!.days[0]).lean();
    const exercise = await Exercise.findById(day!.exercises[0]).lean();
    expect(exercise!.videos.map(String)).toEqual([video.id]);
  });

  it('asigna una copia de su rutina con mensaje, solo a sus clientes y solo rutinas propias', async () => {
    const { coach, client } = await linkedPair();
    const sourceId = await coachRoutine(coach.id);

    const result = await assignClientRoutineService(coach.id, client.id, sourceId, '  Semana 1  ', ' Vamos ');
    expect(result.ok).toBe(true);
    const copy = await Routine.findOne({ userId: client._id }).lean();
    expect(copy).toMatchObject({ name: 'Semana 1', coachMessage: 'Vamos' });
    expect(String(copy!.couchId)).toBe(coach.id);
    expect(String(copy!._id)).not.toBe(sourceId);

    const stranger = await createUser('extraño');
    expect(await assignClientRoutineService(coach.id, stranger.id, sourceId, 'X')).toMatchObject({
      ok: false,
      status: 404,
    });
    const clientRoutine = await coachRoutine(client.id);
    expect(await assignClientRoutineService(coach.id, client.id, clientRoutine, 'X')).toMatchObject({
      ok: false,
      status: 403,
    });
  });

  it('no asigna una rutina a un cliente que ya tiene 100', async () => {
    const { coach, client } = await linkedPair();
    const sourceId = await coachRoutine(coach.id);
    await Routine.insertMany(Array.from({ length: 100 }, (_, i) => ({ userId: client._id, name: `R${i}`, days: [] })));

    expect(await assignClientRoutineService(coach.id, client.id, sourceId, 'Semana 1')).toEqual({
      ok: false,
      status: 400,
      message: 'El cliente ya tiene el máximo de 100 rutinas.',
    });
    expect(await Routine.countDocuments({ userId: client._id })).toBe(100);
  });

  it('edita objetivos y notas del cliente (objetivos separados por comas)', async () => {
    const { coach, client } = await linkedPair();
    const result = await updateClientProfileService(coach.id, client.id, { goals: 'fuerza, movilidad ,', notes: 'ok' });
    expect(result).toMatchObject({ ok: true, data: { goals: ['fuerza', 'movilidad'], notes: 'ok' } });
  });

  it('guarda notas privadas que solo ve ese coach', async () => {
    const { coach, client } = await linkedPair();
    const saved = await updateClientProfileService(coach.id, client.id, { coachNotes: 'Le cuesta la sentadilla' });
    expect(saved).toMatchObject({ ok: true, data: { coachNotes: 'Le cuesta la sentadilla' } });
    expect(await getClientProfileService(coach.id, client.id)).toMatchObject({
      ok: true,
      data: { coachNotes: 'Le cuesta la sentadilla' },
    });

    // El cliente no las ve: ni en su perfil ni al validar la sesión.
    const own = await getProfileService(client.id);
    expect(JSON.stringify(own)).not.toContain('Le cuesta la sentadilla');
    const session = await verifyAuthToken(signSessionToken(await User.findById(client._id).select('+sessionVersion')));
    expect(session.ok).toBe(true);
    expect(JSON.stringify(session)).not.toContain('Le cuesta la sentadilla');

    // Tampoco salen en el listado de clientes.
    expect(JSON.stringify(await listClientsService(coach.id))).not.toContain('Le cuesta la sentadilla');
  });

  it('otro coach no ve las notas privadas del anterior', async () => {
    const { coach, client } = await linkedPair();
    await updateClientProfileService(coach.id, client.id, { coachNotes: 'Privado' });
    // Si la relación cambia sin pasar por desvincular, las notas siguen siendo del primer coach.
    const other = await createUser('otro', 'coach');
    await User.updateOne({ _id: client._id }, { coachId: other._id });
    const view = await getClientProfileService(other.id, client.id);
    expect(view).toMatchObject({ ok: true, data: { coachNotes: '' } });
  });

  it('valida las notas privadas', async () => {
    const { coach, client } = await linkedPair();
    expect(await updateClientProfileService(coach.id, client.id, { coachNotes: 5 })).toMatchObject({
      ok: false,
      status: 400,
    });
    expect(await updateClientProfileService(coach.id, client.id, { coachNotes: 'x'.repeat(2001) })).toMatchObject({
      ok: false,
      status: 400,
    });
    expect((await updateClientProfileService(coach.id, client.id, { coachNotes: 'x'.repeat(2000) })).ok).toBe(true);
  });

  it('aplica los mismos límites que el perfil a las notas y objetivos del cliente', async () => {
    const { coach, client } = await linkedPair();
    expect(await updateClientProfileService(coach.id, client.id, { notes: 'x'.repeat(4001) })).toEqual({
      ok: false,
      status: 400,
      message: 'Notas: máximo 4000 caracteres',
    });
    expect(await updateClientProfileService(coach.id, client.id, { goals: 'x'.repeat(2001) })).toEqual({
      ok: false,
      status: 400,
      message: 'Objetivos: máximo 2000 caracteres',
    });
    expect(await updateClientProfileService(coach.id, client.id, { goals: Array(31).fill('fuerza') })).toEqual({
      ok: false,
      status: 400,
      message: 'Objetivos: máximo 30 elementos',
    });
    expect((await User.findById(client.id).lean())?.notes ?? '').toBe('');
    expect((await updateClientProfileService(coach.id, client.id, { notes: 'x'.repeat(4000) })).ok).toBe(true);
  });

  it('al desvincular se borran las notas privadas', async () => {
    const { coach, client } = await linkedPair();
    await updateClientProfileService(coach.id, client.id, { coachNotes: 'Privado' });
    expect((await removeClientService(coach.id, client.id)).ok).toBe(true);
    const stored = await User.findById(client._id).select('+coachNotes').lean();
    expect(stored!.coachNotes).toBeUndefined();
  });

  it('quitar un cliente lo desvincula y limpia las marcas de coach en sus rutinas', async () => {
    const { coach, client } = await linkedPair();
    await assignClientRoutineService(coach.id, client.id, await coachRoutine(coach.id), 'X', 'hola');

    expect((await removeClientService(coach.id, client.id)).ok).toBe(true);
    expect((await User.findById(client._id).lean())!.coachId).toBeUndefined();
    const copy = await Routine.findOne({ userId: client._id }).lean();
    expect(copy!.couchId).toBeUndefined();
    expect(copy!.coachMessage).toBeUndefined();
  });
});

describe('notas compartidas del cliente', () => {
  it('rechaza con 400 unas notas que no son texto, sin tocar las guardadas', async () => {
    const { coach, client } = await linkedPair();
    await updateClientProfileService(coach.id, client.id, { notes: 'Rodilla sensible' });

    const result = await updateClientProfileService(coach.id, client.id, {
      notes: { $set: 'x' } as unknown as string,
    });

    expect(result).toEqual({ ok: false, status: 400, message: 'Las notas deben ser texto' });
    expect((await User.findById(client.id).lean())?.notes).toBe('Rodilla sensible');
  });
});

describe('vista del atleta', () => {
  it('pasa de sin coach a pendiente a asignado, y marca asignaciones vistas', async () => {
    const coach = await createUser('coach', 'coach');
    const client = await createUser('cliente');
    expect(await getMyCoachOverviewService(client.id)).toEqual({ ok: true, data: { status: 'none' } });

    await requestCoachService(client.id, coach.id);
    expect(await getMyCoachOverviewService(client.id)).toMatchObject({
      ok: true,
      data: { status: 'pending', pendingRequest: { coach: { username: 'coach' } } },
    });

    await acceptCoachRequestService(coach.id, client.id);
    await assignClientRoutineService(coach.id, client.id, await coachRoutine(coach.id), 'X', 'hola');
    const assigned = await getMyCoachOverviewService(client.id);
    expect(assigned).toMatchObject({
      ok: true,
      data: {
        status: 'assigned',
        assignedRoutineCount: 1,
        pendingAssignments: [{ routineName: 'X', coachMessage: 'hola' }],
      },
    });

    const routineId = (assigned as { data: { pendingAssignments: Array<{ routineId: string }> } }).data
      .pendingAssignments[0].routineId;
    expect((await markAssignmentSeenService(client.id, routineId)).ok).toBe(true);
    expect(await getMyCoachOverviewService(client.id)).toMatchObject({ data: { pendingAssignments: [] } });
    expect(await getMyCoachOverviewService(coach.id)).toEqual({ ok: true, data: { status: 'not_applicable' } });
  });

  it('dejar al coach desvincula; sin coach cancela la solicitud pendiente', async () => {
    const { client } = await linkedPair();
    expect(await leaveCoachService(client.id)).toMatchObject({ ok: true, data: { action: 'left' } });
    expect((await User.findById(client._id).lean())!.coachId).toBeUndefined();

    const coach2 = await createUser('coach2', 'coach');
    await requestCoachService(client.id, coach2.id);
    expect(await leaveCoachService(client.id)).toEqual({ ok: true, data: { action: 'cancelled_pending' } });
    expect(await leaveCoachService(client.id)).toMatchObject({ ok: false, status: 400 });
  });
});

describe('coach al que se le quita el rol', () => {
  it('no puede aceptar ni rechazar las solicitudes que le quedaron pendientes', async () => {
    const coach = await createUser('coach', 'coach');
    const client = await createUser('cliente');
    await requestCoachService(client.id, coach.id);
    await User.updateOne({ _id: coach.id }, { $set: { role: 'user' } });

    expect(await acceptCoachRequestService(coach.id, client.id)).toMatchObject({ ok: false, status: 403 });
    expect(await rejectCoachRequestService(coach.id, client.id)).toMatchObject({ ok: false, status: 403 });
    expect((await User.findById(client.id).lean())?.coachId).toBeUndefined();
  });
});
