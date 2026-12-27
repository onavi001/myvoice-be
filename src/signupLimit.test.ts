// Crear cuentas sin límite permitiría saltarse las cuotas gratis por cuenta (IA, chatbot, videos).
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.stubEnv('VERCEL', '1');
vi.mock('./utils/mongodb', () => ({
  connectDB: vi.fn(async () => true),
  requireDb: (_req: unknown, _res: unknown, next: () => void) => next(),
}));
const { SIGNUP_RATE_LIMIT_MAX } = await import('./config');
const { default: app } = await import('./index');

let server: Server;
let baseUrl: string;

beforeAll(() => {
  server = app.listen(0);
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

const signUpFrom = (ip: string) =>
  fetch(`${baseUrl}/api/users`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip },
    body: JSON.stringify({}),
  });

describe('límite de registros', () => {
  it('pasado el límite por hora, esa IP no puede crear más cuentas; otra sí', async () => {
    for (let i = 0; i < SIGNUP_RATE_LIMIT_MAX; i++) {
      expect((await signUpFrom('203.0.113.10')).status).not.toBe(429);
    }
    const blocked = await signUpFrom('203.0.113.10');
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).message).toMatch(/cuentas/);
    expect((await signUpFrom('198.51.100.20')).status).not.toBe(429);
  });
});
