// Sin GOOGLE_CLIENT_IDS configurado, entrar con Google no está disponible.
import express from 'express';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.stubEnv('GOOGLE_CLIENT_IDS', '');
const verifyGoogleIdToken = vi.fn();
vi.mock('../utils/googleIdToken', () => ({ verifyGoogleIdToken }));

const { default: authRoutes } = await import('./authRoutes');

let server: Server;
let baseUrl: string;

beforeAll(() => {
  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRoutes);
  server = app.listen(0);
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

describe('POST /api/auth/google sin configurar', () => {
  it('responde 503 sin intentar verificar', async () => {
    const res = await fetch(`${baseUrl}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: 'tok' }),
    });
    expect(res.status).toBe(503);
    expect(verifyGoogleIdToken).not.toHaveBeenCalled();
  });
});
