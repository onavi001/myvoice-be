// Pruebas de autorización de punta a punta: entradas maliciosas contra las rutas reales.
import express from 'express';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import AdminCoachRequest from '../models/AdminCoachRequest';
import CoachRequest from '../models/CoachRequest';
import Day from '../models/Day';
import Exercise from '../models/Exercise';
import Routine from '../models/Routine';
import User from '../models/Users';
import Video from '../models/Video'; // populate('videos') necesita el modelo registrado, como en el servidor real
import { signSessionToken } from '../utils/sessionToken';
import adminRoutes from './adminRoutes';
import authRoutes from './authRoutes';
import coachRoutes from './coachRoutes';
import exerciseRoutes from './exerciseRoutes';
import userRoutes from './userRoutes';

vi.mock('../utils/email', () => ({ sendEmail: vi.fn() }));
const { sendEmail } = await import('../utils/email');

let mongo: MongoMemoryServer;
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  const app = express();
  app.use(express.json());
  app.use('/api/admin', adminRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/coaches', coachRoutes);
  app.use('/api/exercises', exerciseRoutes);
  server = app.listen(0);
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.close();
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  vi.mocked(sendEmail).mockClear();
  await Promise.all([
    User.deleteMany({}),
    CoachRequest.deleteMany({}),
    AdminCoachRequest.deleteMany({}),
    Routine.deleteMany({}),
    Day.deleteMany({}),
    Exercise.deleteMany({}),
  ]);
});

const createUser = async (name: string, role: 'user' | 'coach' | 'admin' = 'user') =>
  User.create({ username: name, email: `${name}@x.y`, password: await bcrypt.hash('secreta', 4), role });

const post = (path: string, body: unknown, token?: string) =>
  fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });

describe('POST /api/coaches/accept', () => {
  it('no permite vincular a un usuario que no envió la solicitud usando operadores', async () => {
    const victim = await createUser('victima'); // cuenta más antigua: la primera que devuelve Mongo
    const coach = await createUser('coach', 'coach');
    const accomplice = await createUser('complice');
    await CoachRequest.create({ userId: accomplice._id, coachId: coach._id, status: 'pending' });

    const res = await post('/api/coaches/accept', { id: { $in: [accomplice.id, victim.id] } }, signSessionToken(coach));

    expect(res.status).toBe(400);
    expect((await User.findById(victim._id).lean())!.coachId).toBeUndefined();
  });

  it('acepta una solicitud legítima', async () => {
    const coach = await createUser('coach', 'coach');
    const client = await createUser('cliente');
    await CoachRequest.create({ userId: client._id, coachId: coach._id, status: 'pending' });

    const res = await post('/api/coaches/accept', { id: client.id }, signSessionToken(coach));

    expect(res.status).toBe(201);
    expect(String((await User.findById(client._id).lean())!.coachId)).toBe(coach.id);
  });

  it('no acepta la solicitud de quien ya no es atleta', async () => {
    const coach = await createUser('coach', 'coach');
    const other = await createUser('otro', 'coach');
    await CoachRequest.create({ userId: other._id, coachId: coach._id, status: 'pending' });

    const res = await post('/api/coaches/accept', { id: other.id }, signSessionToken(coach));

    expect(res.status).toBe(400);
    expect((await User.findById(other._id).lean())!.coachId).toBeUndefined();
    expect(await CoachRequest.findOne({ userId: other._id }).lean()).toMatchObject({ status: 'pending' });
  });
});

describe('autenticación', () => {
  it('login no acepta operadores en el correo', async () => {
    await createUser('ana');
    const res = await post('/api/auth/login', { email: { $ne: null }, password: 'secreta' });
    expect(res.status).toBe(400);
  });

  it('login responde igual si el correo no existe o la contraseña es incorrecta', async () => {
    await createUser('ana');
    const unknown = await post('/api/auth/login', { email: 'nadie@x.y', password: 'secreta' });
    const wrong = await post('/api/auth/login', { email: 'ana@x.y', password: 'otra' });
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect((await unknown.json()).message).toBe((await wrong.json()).message);
  });

  it('login correcto sigue funcionando', async () => {
    await createUser('ana');
    const res = await post('/api/auth/login', { email: 'ana@x.y', password: 'secreta' });
    expect(res.status).toBe(200);
  });

  it('forgot-password no envía correos a usuarios elegidos por patrón', async () => {
    await createUser('ana');
    const res = await post('/api/auth/forgot-password', { email: { $regex: '^a' } });
    expect(res.status).toBe(400);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('el registro rechaza cuerpos incompletos con 400', async () => {
    const res = await post('/api/users', { username: 'x', email: 'x@x.y' });
    expect(res.status).toBe(400);
  });
});

describe('PUT /api/exercises/:id', () => {
  it('ignora campos desconocidos y operadores, y acepta el cuerpo que manda la app', async () => {
    const user = await createUser('ana');
    const exercise = await Exercise.create({ name: 'Press', sets: 3, reps: 10 });
    const day = await Day.create({ dayName: 'Día', exercises: [exercise._id] });
    await Routine.create({ userId: user._id, name: 'R', days: [day._id] });

    const res = await fetch(`${baseUrl}/api/exercises/${exercise.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${signSessionToken(user)}` },
      body: JSON.stringify({ _id: exercise.id, __v: 0, name: 'Press banca', sets: 4, videos: [], $unset: { name: 1 } }),
    });

    expect(res.status).toBe(200);
    const saved = await Exercise.findById(exercise._id).lean();
    expect(saved).toMatchObject({ name: 'Press banca', sets: 4 });
  });

  it('guarda los videos como ids y rechaza videos sin crear con 400', async () => {
    const user = await createUser('ana');
    const exercise = await Exercise.create({ name: 'Press', sets: 3, reps: 10 });
    const day = await Day.create({ dayName: 'Día', exercises: [exercise._id] });
    await Routine.create({ userId: user._id, name: 'R', days: [day._id] });
    const [a, b] = await Video.create([
      { url: 'https://www.youtube.com/embed/aaaaaaaaaaa', isCurrent: true },
      { url: 'https://www.youtube.com/embed/bbbbbbbbbbb', isCurrent: false },
    ]);
    const put = (videos: unknown) =>
      fetch(`${baseUrl}/api/exercises/${exercise.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${signSessionToken(user)}` },
        body: JSON.stringify({ videos }),
      });

    // Como id y como video poblado (lo que manda la app al editar el ejercicio completo).
    const ok = await put([a.id, { _id: b.id, url: b.url, isCurrent: false, __v: 0 }]);
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as { data: { videos: { url: string }[] } };
    expect(body.data.videos.map((v) => v.url)).toEqual([a.url, b.url]);

    for (const bad of [[{ url: 'https://youtu.be/ccccccccccc', isCurrent: false }], ['no-es-un-id'], [{ $gt: '' }]]) {
      expect((await put(bad)).status, JSON.stringify(bad)).toBe(400);
    }
    const saved = await Exercise.findById(exercise._id).lean();
    expect(saved!.videos.map(String)).toEqual([a.id, b.id]);
  });
});

describe('PUT /api/admin/users/:id', () => {
  const put = (id: string, body: unknown, token: string) =>
    fetch(`${baseUrl}/api/admin/users/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });

  it('al ascender a un atleta lo desvincula de su coach y cancela las solicitudes que envió', async () => {
    const admin = await createUser('admin', 'admin');
    const coach = await createUser('leo', 'coach');
    const other = await createUser('mia', 'coach');
    for (const role of ['coach', 'admin'] as const) {
      const athlete = await createUser(`ana-${role}`);
      await User.updateOne(
        { _id: athlete._id },
        { $set: { coachId: coach._id, coachNotes: { coachId: coach._id, text: 'rodilla' } } }
      );
      await CoachRequest.create({ userId: athlete._id, coachId: other._id, status: 'pending' });
      const routine = await Routine.create({ userId: athlete._id, name: 'Fuerza', days: [], couchId: coach._id });

      const res = await put(
        athlete.id,
        { name: athlete.username, email: `${role}@correo.com`, role },
        signSessionToken(admin)
      );
      expect(res.status, role).toBe(200);

      const saved = await User.findById(athlete._id).select('+coachNotes').lean();
      expect(saved?.coachId, role).toBeUndefined();
      expect(saved?.coachNotes, role).toBeUndefined();
      expect((await Routine.findById(routine._id).lean())?.couchId, role).toBeUndefined();
      expect(await CoachRequest.findOne({ userId: athlete._id }).lean(), role).toMatchObject({ status: 'rejected' });
    }
  });

  it('editar a un atleta sin cambiarle el rol no lo desvincula', async () => {
    const admin = await createUser('admin', 'admin');
    const coach = await createUser('leo', 'coach');
    const athlete = await createUser('ana');
    await User.updateOne({ _id: athlete._id }, { $set: { coachId: coach._id } });

    const res = await put(
      athlete.id,
      { name: 'Ana 2', email: 'ana@correo.com', role: 'user' },
      signSessionToken(admin)
    );
    expect(res.status).toBe(200);
    expect(String((await User.findById(athlete._id).lean())!.coachId)).toBe(coach.id);
  });

  it('acepta los nombres que permite el registro (acentos, ñ, apóstrofos, cortos)', async () => {
    const admin = await createUser('admin', 'admin');
    const token = signSessionToken(admin);
    for (const name of ['José Núñez', "D'Angelo", 'Al', 'María-José O.']) {
      const target = await createUser(`t${Math.random().toString(36).slice(2, 8)}`);
      const res = await put(target.id, { name, email: `${target.username}@correo.com`, role: 'coach' }, token);
      expect(res.status, name).toBe(200);
      expect(await User.findById(target._id).lean()).toMatchObject({ username: name, role: 'coach' });
    }
  });

  it('sigue rechazando nombres vacíos o demasiado largos y roles inválidos', async () => {
    const admin = await createUser('admin', 'admin');
    const target = await createUser('ana');
    const token = signSessionToken(admin);
    for (const body of [
      { name: '   ', email: 'ana@correo.com', role: 'user' },
      { name: 'x'.repeat(81), email: 'ana@correo.com', role: 'user' },
      { name: 'Ana', email: 'ana@correo.com', role: 'superadmin' },
      { name: 'Ana', email: 'no-es-correo', role: 'user' },
    ]) {
      expect((await put(target.id, body, token)).status, JSON.stringify(body)).toBe(400);
    }
    expect(await User.findById(target._id).lean()).toMatchObject({ username: 'ana', role: 'user' });
  });

  it('al quitarle el rol a un coach rechaza sus solicitudes pendientes, y el atleta puede pedir otro coach', async () => {
    const admin = await createUser('admin', 'admin');
    const coach = await createUser('leo', 'coach');
    const other = await createUser('mia', 'coach');
    const athlete = await createUser('ana');
    const token = signSessionToken(athlete);
    const requestCoach = (coachId: string) =>
      fetch(`${baseUrl}/api/coaches/requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ id: coachId }),
      });
    expect((await requestCoach(coach.id)).status).toBe(201);

    const res = await put(coach.id, { name: 'leo', email: 'leo@correo.com', role: 'user' }, signSessionToken(admin));
    expect(res.status).toBe(200);

    expect(await CoachRequest.findOne({ coachId: coach.id }).lean()).toMatchObject({ status: 'rejected' });
    expect((await requestCoach(other.id)).status).toBe(201);
  });

  it('al quitarle el rol a un coach desvincula a sus clientes y les deja sus rutinas sin asignar', async () => {
    const admin = await createUser('admin', 'admin');
    const coach = await createUser('leo', 'coach');
    const other = await createUser('mia', 'coach');
    const client = await createUser('ana');
    const otherClient = await createUser('eva');
    await User.updateOne(
      { _id: client._id },
      { $set: { coachId: coach._id, coachNotes: { coachId: coach._id, text: 'rodilla' } } }
    );
    await User.updateOne({ _id: otherClient._id }, { $set: { coachId: other._id } });
    const routine = await Routine.create({
      userId: client._id,
      name: 'Fuerza',
      days: [],
      couchId: coach._id,
      coachMessage: 'Vamos',
    });
    const otherRoutine = await Routine.create({ userId: otherClient._id, name: 'Otra', days: [], couchId: other._id });
    expect((await User.findById(client._id).select('+coachNotes').lean())?.coachNotes?.text).toBe('rodilla');

    const res = await put(coach.id, { name: 'leo', email: 'leo@correo.com', role: 'user' }, signSessionToken(admin));
    expect(res.status).toBe(200);

    const updatedClient = await User.findById(client._id).select('+coachNotes').lean();
    expect(updatedClient?.coachId).toBeUndefined();
    expect(updatedClient?.coachNotes).toBeUndefined();
    const updatedRoutine = await Routine.findById(routine._id).lean();
    expect(updatedRoutine?.couchId).toBeUndefined();
    expect(updatedRoutine?.coachMessage).toBeUndefined();
    expect(updatedRoutine?.name).toBe('Fuerza');

    // Los clientes de otros coaches no se tocan.
    expect((await User.findById(otherClient._id).lean())?.coachId?.toString()).toBe(other.id);
    expect((await Routine.findById(otherRoutine._id).lean())?.couchId?.toString()).toBe(other.id);
  });

  it('cambiar los datos de un coach sin quitarle el rol no desvincula a sus clientes', async () => {
    const admin = await createUser('admin', 'admin');
    const coach = await createUser('leo', 'coach');
    const client = await createUser('ana');
    await User.updateOne({ _id: client._id }, { $set: { coachId: coach._id } });

    const res = await put(coach.id, { name: 'Leo 2', email: 'leo@correo.com', role: 'coach' }, signSessionToken(admin));
    expect(res.status).toBe(200);
    expect((await User.findById(client._id).lean())?.coachId?.toString()).toBe(coach.id);
  });

  it('un usuario que no es admin no puede editar usuarios', async () => {
    const user = await createUser('leo');
    const target = await createUser('ana');
    const res = await put(target.id, { name: 'Ana', email: 'ana@correo.com', role: 'admin' }, signSessionToken(user));
    expect(res.status).toBe(403);
  });

  it('no deja quitar el rol al último administrador, ni a sí mismo', async () => {
    const admin = await createUser('admin', 'admin');
    const token = signSessionToken(admin);
    for (const role of ['user', 'coach']) {
      const res = await put(admin.id, { name: 'admin', email: 'admin@correo.com', role }, token);
      expect(res.status, role).toBe(409);
      expect(((await res.json()) as { message: string }).message).toBe(
        'No se puede quitar el rol al último administrador'
      );
    }
    expect(await User.findById(admin._id).lean()).toMatchObject({ role: 'admin', email: 'admin@x.y' });

    // Editar sus otros datos sigue funcionando.
    expect((await put(admin.id, { name: 'Admin 2', email: 'admin@correo.com', role: 'admin' }, token)).status).toBe(
      200
    );
  });

  it('con otro administrador sí se puede quitar el rol, también a uno mismo', async () => {
    const admin = await createUser('admin', 'admin');
    const other = await createUser('otro', 'admin');
    const res = await put(
      admin.id,
      { name: 'admin', email: 'admin@correo.com', role: 'user' },
      signSessionToken(admin)
    );
    expect(res.status).toBe(200);
    expect(await User.findById(admin._id).lean()).toMatchObject({ role: 'user' });
    // Ahora "otro" es el último: no puede quitarse el rol.
    const last = await put(
      other.id,
      { name: 'otro', email: 'otro@correo.com', role: 'coach' },
      signSessionToken(other)
    );
    expect(last.status).toBe(409);
  });

  it('dos administradores quitándose el rol a la vez dejan al menos uno', async () => {
    // En la carrera puede ganar uno o rechazarse ambos (409, pueden reintentar); nunca quedarse sin admin.
    const a = await createUser('ana', 'admin');
    const b = await createUser('bea', 'admin');
    const results = await Promise.all([
      put(a.id, { name: 'ana', email: 'ana@correo.com', role: 'user' }, signSessionToken(a)),
      put(b.id, { name: 'bea', email: 'bea@correo.com', role: 'user' }, signSessionToken(b)),
    ]);
    const statuses = results.map((r) => r.status);
    expect(statuses.every((st) => st === 200 || st === 409)).toBe(true);
    expect(statuses).not.toEqual([200, 200]);
    const roles = await Promise.all([a, b].map(async (u) => (await User.findById(u._id).lean())!.role));
    expect(roles).toEqual(statuses.map((st) => (st === 200 ? 'user' : 'admin')));
    expect(await User.countDocuments({ role: 'admin' })).toBeGreaterThanOrEqual(1);
  });
});

describe('POST /api/admin/coach-requests/:id/approve', () => {
  it('aprueba y asciende a un usuario, pero no degrada a quien ya es admin', async () => {
    const admin = await createUser('admin', 'admin');
    const token = signSessionToken(admin);
    const ana = await createUser('ana');
    const leo = await createUser('leo');
    const forAna = await AdminCoachRequest.create({ userId: ana._id, message: 'Soy entrenadora', status: 'pending' });
    // Leo pidió ser coach y después lo hicieron admin.
    const forLeo = await AdminCoachRequest.create({ userId: leo._id, message: 'Quiero entrenar', status: 'pending' });
    await User.updateOne({ _id: leo._id }, { $set: { role: 'admin' } });

    expect((await post(`/api/admin/coach-requests/${forAna.id}/approve`, {}, token)).status).toBe(200);
    expect((await post(`/api/admin/coach-requests/${forLeo.id}/approve`, {}, token)).status).toBe(200);

    const [savedAna, savedLeo] = await Promise.all([User.findById(ana._id).lean(), User.findById(leo._id).lean()]);
    expect(savedAna).toMatchObject({ role: 'coach' });
    expect(savedAna!.coachCode).toBeTruthy();
    expect(savedLeo).toMatchObject({ role: 'admin' });
    expect(savedLeo!.coachCode).toBeUndefined();
  });

  it('al aprobar a un atleta lo desvincula de su coach y cancela las solicitudes que envió', async () => {
    const admin = await createUser('admin', 'admin');
    const coach = await createUser('leo', 'coach');
    const athlete = await createUser('ana');
    await User.updateOne({ _id: athlete._id }, { $set: { coachId: coach._id } });
    const pending = await CoachRequest.create({ userId: athlete._id, coachId: coach._id, status: 'pending' });
    const request = await AdminCoachRequest.create({
      userId: athlete._id,
      message: 'Soy entrenadora',
      status: 'pending',
    });

    expect((await post(`/api/admin/coach-requests/${request.id}/approve`, {}, signSessionToken(admin))).status).toBe(
      200
    );

    expect(await User.findById(athlete._id).lean()).toMatchObject({ role: 'coach' });
    expect((await User.findById(athlete._id).lean())!.coachId).toBeUndefined();
    expect(await CoachRequest.findById(pending._id).lean()).toMatchObject({ status: 'rejected' });
  });
});
