// Cambiar el correo o borrar la cuenta comprueban la contraseña: con una sesión ajena no se debe poder adivinarla.
import express from 'express';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import User from '../models/Users';
import { signSessionToken } from '../utils/sessionToken';
import profileRoutes from './profileRoutes';
import { PASSWORD_ATTEMPTS_MAX } from '../middleware/passwordAttemptLimiter';

let mongo: MongoMemoryServer;
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  const app = express();
  app.use(express.json());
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
  await User.deleteMany({});
});

const request = (method: string, body: unknown, token: string) =>
  fetch(`${baseUrl}/api/profile`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });

const tokenFor = async (email: string) =>
  signSessionToken(
    await User.create({ username: email.split('@')[0], email, password: await bcrypt.hash('secreta-1', 4) })
  );

describe('intentos de contraseña en el perfil', () => {
  it('tras varios intentos fallidos bloquea más comprobaciones de esa cuenta, no las de otras', async () => {
    const ana = await tokenFor('ana@correo.com');
    for (let i = 0; i < PASSWORD_ATTEMPTS_MAX; i++) {
      const res = await request('PUT', { email: 'nuevo@correo.com', oldPassword: `mal-${i}` }, ana);
      expect(res.status).toBe(400);
    }
    const blocked = await request('PUT', { email: 'nuevo@correo.com', oldPassword: 'secreta-1' }, ana);
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).message).toMatch(/Demasiados intentos/);
    expect((await request('DELETE', { password: 'secreta-1' }, ana)).status).toBe(429);
    expect((await User.findOne({ username: 'ana' }).lean())?.email).toBe('ana@correo.com');

    // Guardar el perfil sin contraseña sigue funcionando.
    expect((await request('PUT', { bio: 'Hola' }, ana)).status).toBe(200);

    const bea = await tokenFor('bea@correo.com');
    expect((await request('PUT', { email: 'bea2@correo.com', oldPassword: 'secreta-1' }, bea)).status).toBe(200);
  });

  it('las comprobaciones correctas no cuentan para el límite', async () => {
    const ana = await tokenFor('ana@correo.com');
    for (let i = 0; i <= PASSWORD_ATTEMPTS_MAX; i++) {
      const res = await request('PUT', { email: `ana${i}@correo.com`, oldPassword: 'secreta-1' }, ana);
      expect(res.status).toBe(200);
    }
  });
});
