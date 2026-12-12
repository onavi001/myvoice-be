// Cierre de sesiones al cambiar la contraseña (sessionVersion en el JWT).
import express from 'express';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import User from '../models/Users';
import authRoutes from './authRoutes';
import profileRoutes from './profileRoutes';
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
  app.use('/api/auth', authRoutes);
  app.use('/api/profile', profileRoutes);
  app.use('/api/users', userRoutes);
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
  await User.deleteMany({});
  await User.create({ username: 'ana', email: 'ana@x.y', password: await bcrypt.hash('vieja-123', 4) });
});

const request = (method: string, path: string, token?: string, body?: unknown) =>
  fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });

async function login(password = 'vieja-123'): Promise<{ token: string; user: Record<string, unknown> }> {
  const res = await request('POST', '/api/auth/login', undefined, { email: 'ana@x.y', password });
  expect(res.status).toBe(200);
  return (await res.json()).data;
}

const profileStatus = async (token: string) => (await request('GET', '/api/profile', token)).status;

describe('sesiones', () => {
  it('los tokens anteriores a sessionVersion siguen siendo válidos', async () => {
    const user = await User.findOne({ email: 'ana@x.y' }).lean();
    const legacy = jwt.sign({ userId: String(user!._id), email: 'ana@x.y' }, 'test-secret', { expiresIn: '30d' });
    expect(await profileStatus(legacy)).toBe(200);
  });

  it('restablecer la contraseña cierra todas las sesiones', async () => {
    const { token } = await login();
    await request('POST', '/api/auth/forgot-password', undefined, { email: 'ana@x.y' });
    const html = vi.mocked(sendEmail).mock.calls[0][0].html;
    const resetToken = /token=([^"<\s]+)/.exec(html)![1];

    const reset = await request('POST', '/api/auth/reset-password', undefined, {
      token: resetToken,
      password: 'nueva-456',
    });
    expect(reset.status).toBe(200);

    expect(await profileStatus(token)).toBe(401);
    expect((await request('GET', '/api/auth/verify', token)).status).toBe(401);
    expect(await profileStatus((await login('nueva-456')).token)).toBe(200);
  });

  it('cambiar la contraseña desde el perfil cierra las otras sesiones y mantiene esta', async () => {
    const other = (await login()).token;
    const current = (await login()).token;

    const res = await request('PUT', '/api/profile', current, { password: 'nueva-456', oldPassword: 'vieja-123' });
    expect(res.status).toBe(200);
    const { token: renewed, ...profile } = (await res.json()).data;

    expect(typeof renewed).toBe('string');
    expect(profile).not.toHaveProperty('password');
    expect(await profileStatus(renewed)).toBe(200);
    expect(await profileStatus(current)).toBe(401);
    expect(await profileStatus(other)).toBe(401);
  });

  it('editar el perfil sin cambiar la contraseña no cierra sesiones ni devuelve token', async () => {
    const { token } = await login();
    const res = await request('PUT', '/api/profile', token, { bio: 'hola' });
    expect((await res.json()).data).not.toHaveProperty('token');
    expect(await profileStatus(token)).toBe(200);
  });

  it('no expone sessionVersion en las respuestas', async () => {
    const { token, user } = await login();
    expect(user).not.toHaveProperty('sessionVersion');
    const verify = (await (await request('GET', '/api/auth/verify', token)).json()).data;
    expect(verify.user).not.toHaveProperty('sessionVersion');
    const profile = (await (await request('GET', '/api/profile', token)).json()).data;
    expect(profile).not.toHaveProperty('sessionVersion');
  });
});

describe('regla de contraseña: mínimo 8 caracteres de cualquier tipo', () => {
  const RULE = 'La contraseña debe tener al menos 8 caracteres';
  const messageOf = async (res: Response) => (await res.json()).message;

  it('el registro rechaza contraseñas cortas y acepta 8 caracteres de cualquier tipo', async () => {
    const short = await request('POST', '/api/users', undefined, {
      username: 'bea',
      email: 'bea@x.y',
      password: 'corta1',
    });
    expect(short.status).toBe(400);
    expect(await messageOf(short)).toBe(RULE);
    expect(await User.countDocuments({ email: 'bea@x.y' })).toBe(0);

    const ok = await request('POST', '/api/users', undefined, {
      username: 'bea',
      email: 'bea@x.y',
      password: 'mi clave',
    });
    expect(ok.status).toBe(201);
    const accented = await request('POST', '/api/users', undefined, {
      username: 'cris',
      email: 'cris@x.y',
      password: 'contraseña-ñ',
    });
    expect(accented.status).toBe(201);
  });

  it('sin contraseña el registro sigue diciendo qué falta', async () => {
    const res = await request('POST', '/api/users', undefined, { username: 'bea', email: 'bea@x.y' });
    expect(res.status).toBe(400);
    expect(await messageOf(res)).toBe('Nombre, correo y contraseña son requeridos');
  });

  it('restablecer rechaza una contraseña corta sin gastar el enlace', async () => {
    await request('POST', '/api/auth/forgot-password', undefined, { email: 'ana@x.y' });
    const resetToken = /token=([^"<\s]+)/.exec(vi.mocked(sendEmail).mock.calls[0][0].html)![1];

    const short = await request('POST', '/api/auth/reset-password', undefined, {
      token: resetToken,
      password: '1234567',
    });
    expect(short.status).toBe(400);
    expect(await messageOf(short)).toBe(RULE);
    await login('vieja-123');

    const ok = await request('POST', '/api/auth/reset-password', undefined, {
      token: resetToken,
      password: '12345678',
    });
    expect(ok.status).toBe(200);
    await login('12345678');
  });

  it('cambiar la contraseña en el perfil aplica la regla; vacía no la cambia', async () => {
    const { token } = await login();
    const short = await request('PUT', '/api/profile', token, { password: 'Ab1!', oldPassword: 'vieja-123' });
    expect(short.status).toBe(400);
    expect(await messageOf(short)).toBe(RULE);
    expect(await profileStatus(token)).toBe(200);

    const empty = await request('PUT', '/api/profile', token, { password: '', oldPassword: '', bio: 'hola' });
    expect(empty.status).toBe(200);
    await login('vieja-123');
  });

  it('las cuentas con contraseñas cortas de antes siguen pudiendo entrar', async () => {
    await User.updateOne({ email: 'ana@x.y' }, { password: await bcrypt.hash('abc', 4) });
    await login('abc');
  });
});
