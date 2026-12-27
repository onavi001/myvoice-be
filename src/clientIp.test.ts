// Detrás del proxy de Vercel, los límites por IP deben usar la IP de cada usuario, no la del proxy.
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.stubEnv('VERCEL', '1');
vi.mock('./utils/mongodb', () => ({
  connectDB: vi.fn(async () => true),
  requireDb: (_req: unknown, _res: unknown, next: () => void) => next(),
}));
const { AUTH_RATE_LIMIT_MAX } = await import('./config');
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

/** Como llega desde Vercel: su proxy pone la IP pública del cliente en X-Forwarded-For. */
const loginFrom = (ip: string) =>
  fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip },
    body: JSON.stringify({}),
  });

describe('IP del cliente detrás del proxy', () => {
  it('el límite de intentos de un usuario no bloquea a otro que entra por el mismo proxy', async () => {
    for (let i = 0; i < AUTH_RATE_LIMIT_MAX; i++) {
      expect((await loginFrom('203.0.113.10')).status).not.toBe(429);
    }
    expect((await loginFrom('203.0.113.10')).status).toBe(429);
    expect((await loginFrom('198.51.100.20')).status).not.toBe(429);
  });
});
