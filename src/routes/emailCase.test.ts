// Los correos no distinguen mayúsculas: "Ana@X.y" y "ana@x.y" son la misma cuenta.
import express from 'express';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import User from '../models/Users';
import { signSessionToken } from '../utils/sessionToken';
import adminRoutes from './adminRoutes';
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
  app.use('/api/admin', adminRoutes);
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
});

const request = (method: string, path: string, body?: unknown, token?: string) =>
  fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });

/** Una cuenta creada antes de normalizar, con el correo tal como se escribió. */
const legacyUser = async (email: string, role: 'user' | 'admin' = 'user') =>
  User.create({ username: email.split('@')[0], email, password: await bcrypt.hash('secreta-1', 4), role });

describe('correos sin distinguir mayúsculas', () => {
  it('el registro guarda el correo en minúsculas y se entra escribiéndolo de otra forma', async () => {
    const signup = await request('POST', '/api/users', {
      username: 'Ana',
      email: ' Ana@Correo.COM ',
      password: 'secreta-1',
    });
    expect(signup.status).toBe(201);
    expect((await User.findOne().lean())?.email).toBe('ana@correo.com');

    const login = await request('POST', '/api/auth/login', { email: 'ANA@correo.com', password: 'secreta-1' });
    expect(login.status).toBe(200);
  });

  it('no deja registrar un correo que ya existe con otras mayúsculas', async () => {
    await legacyUser('Ana@Correo.com');
    const res = await request('POST', '/api/users', {
      username: 'Otra',
      email: 'ana@correo.com',
      password: 'secreta-1',
    });
    expect(res.status).toBe(400);
    expect(await User.countDocuments()).toBe(1);
  });

  it('una cuenta antigua con mayúsculas entra y recupera la contraseña escribiendo el correo en minúsculas', async () => {
    await legacyUser('Ana@Correo.com');

    const login = await request('POST', '/api/auth/login', { email: 'ana@correo.com', password: 'secreta-1' });
    expect(login.status).toBe(200);

    const forgot = await request('POST', '/api/auth/forgot-password', { email: 'ana@correo.com' });
    expect(forgot.status).toBe(200);
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });

  it('el correo no se toma como patrón', async () => {
    await legacyUser('ana@correo.com');
    const login = await request('POST', '/api/auth/login', { email: '.*@correo.com', password: 'secreta-1' });
    expect(login.status).toBe(401);
  });

  it('el perfil guarda el correo nuevo en minúsculas y no deja usar el de otra cuenta con otras mayúsculas', async () => {
    const ana = await legacyUser('ana@correo.com');
    await legacyUser('Bea@Correo.com');
    const token = signSessionToken(ana);

    const taken = await request(
      'PUT',
      '/api/profile',
      { username: 'ana', email: 'bea@correo.com', oldPassword: 'secreta-1' },
      token
    );
    expect(taken.status).toBe(400);

    const ok = await request(
      'PUT',
      '/api/profile',
      { username: 'ana', email: 'Ana.Nueva@Correo.com', oldPassword: 'secreta-1' },
      token
    );
    expect(ok.status).toBe(200);
    expect((await User.findById(ana.id).lean())?.email).toBe('ana.nueva@correo.com');
  });

  it('la administración no deja asignar el correo de otra cuenta con otras mayúsculas', async () => {
    const admin = await legacyUser('root@correo.com', 'admin');
    const ana = await legacyUser('ana@correo.com');
    await legacyUser('Bea@Correo.com');

    const res = await request(
      'PUT',
      `/api/admin/users/${ana.id}`,
      { name: 'ana', email: 'BEA@correo.com', role: 'user' },
      signSessionToken(admin)
    );
    expect(res.status).toBe(400);
    expect((await User.findById(ana.id).lean())?.email).toBe('ana@correo.com');
  });
});

describe('registro con un correo inválido', () => {
  it('rechaza el registro y explica que el correo no es válido', async () => {
    for (const email of ['ana', 'ana@correo', 'ana @correo.com']) {
      const res = await request('POST', '/api/users', { username: 'Ana', email, password: 'secreta-1' });
      expect(res.status).toBe(400);
      expect(((await res.json()) as { message: string }).message).toBe('Ingresa un correo válido');
    }
    expect(await User.countDocuments()).toBe(0);
  });

  it('una cuenta antigua con un correo sin formato sigue pudiendo entrar', async () => {
    await legacyUser('ana');
    const login = await request('POST', '/api/auth/login', { email: 'ana', password: 'secreta-1' });
    expect(login.status).toBe(200);
  });
});

describe('DELETE /api/profile', () => {
  it('borra la cuenta solo con la contraseña, y después no se puede entrar ni usar la sesión', async () => {
    await request('POST', '/api/users', { username: 'Ana', email: 'ana@correo.com', password: 'secreta-1' });
    const login = await request('POST', '/api/auth/login', { email: 'ana@correo.com', password: 'secreta-1' });
    const { token } = ((await login.json()) as { data: { token: string } }).data;

    const missing = await request('DELETE', '/api/profile', {}, token);
    expect(missing.status).toBe(400);
    expect(((await missing.json()) as { message: string }).message).toBe('Escribe tu contraseña para confirmar');

    const wrong = await request('DELETE', '/api/profile', { password: 'otra-cosa' }, token);
    expect(wrong.status).toBe(400);
    expect(await User.countDocuments()).toBe(1);

    expect((await request('DELETE', '/api/profile', { password: 'secreta-1' }, token)).status).toBe(200);
    expect(await User.countDocuments()).toBe(0);
    expect((await request('GET', '/api/profile', undefined, token)).status).toBe(401);
    expect(
      (await request('POST', '/api/auth/login', { email: 'ana@correo.com', password: 'secreta-1' })).status
    ).not.toBe(200);
  });
});
