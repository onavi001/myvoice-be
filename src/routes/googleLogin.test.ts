// Entrar o registrarse con Google: el servidor verifica el ID token y crea la cuenta si no existe.
import express from 'express';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.stubEnv('GOOGLE_CLIENT_IDS', 'web-client.apps.googleusercontent.com');

const verifyGoogleIdToken = vi.fn();
vi.mock('../utils/googleIdToken', () => ({
  verifyGoogleIdToken: (...args: unknown[]) => verifyGoogleIdToken(...args),
}));

const { default: User } = await import('../models/Users');
const { default: authRoutes } = await import('./authRoutes');
const { verifySessionToken } = await import('../utils/sessionToken');

let mongo: MongoMemoryServer;
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRoutes);
  server = app.listen(0);
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.close();
  await mongoose.disconnect();
  await mongo.stop();
  vi.unstubAllEnvs();
});

beforeEach(async () => {
  await User.deleteMany({});
  verifyGoogleIdToken.mockReset();
});

const google = (body: unknown) =>
  fetch(`${baseUrl}/api/auth/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

describe('POST /api/auth/google', () => {
  it('crea la cuenta la primera vez y devuelve la sesión', async () => {
    verifyGoogleIdToken.mockResolvedValue({ email: 'Ana@Gmail.com', emailVerified: true, name: 'Ana López' });
    const res = await google({ idToken: 'tok' });
    expect(res.status).toBe(200);
    const { data } = await res.json();
    expect(data.created).toBe(true);
    expect(data.user).toMatchObject({ username: 'Ana López', email: 'ana@gmail.com', role: 'user' });
    expect(data.user.password).toBeUndefined();
    expect(verifySessionToken(data.token)?.userId).toBe(data.user._id);
    expect(verifyGoogleIdToken).toHaveBeenCalledWith('tok', ['web-client.apps.googleusercontent.com']);
  });

  it('entra en la cuenta existente con ese correo sin crear otra', async () => {
    await User.create({ username: 'ana', email: 'ana@gmail.com', password: await bcrypt.hash('x', 4) });
    verifyGoogleIdToken.mockResolvedValue({ email: 'ana@gmail.com', emailVerified: true, name: 'Ana' });
    const res = await google({ idToken: 'tok' });
    expect(res.status).toBe(200);
    const { data } = await res.json();
    expect(data.created).toBe(false);
    expect(data.user.username).toBe('ana');
    expect(await User.countDocuments({})).toBe(1);
  });

  it('rechaza un token inválido o un correo sin verificar', async () => {
    verifyGoogleIdToken.mockResolvedValueOnce(null);
    expect((await google({ idToken: 'malo' })).status).toBe(401);
    verifyGoogleIdToken.mockResolvedValueOnce({ email: 'x@gmail.com', emailVerified: false, name: 'X' });
    expect((await google({ idToken: 'tok' })).status).toBe(401);
    expect(await User.countDocuments({})).toBe(0);
  });

  it('pide el token', async () => {
    expect((await google({})).status).toBe(400);
    expect(verifyGoogleIdToken).not.toHaveBeenCalled();
  });
});
