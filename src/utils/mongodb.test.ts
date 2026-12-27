// Arranque: si la conexión a MongoDB falla, el servidor no se apaga (en Vercel eso es un 500 FUNCTION_INVOCATION_FAILED).
import express from 'express';
import type { AddressInfo } from 'net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../config')>()),
  MONGO_URI: 'mongodb://example.invalid/test',
}));
vi.mock('../models/pendingRequestIndexes', () => ({ ensurePendingRequestIndexes: vi.fn(async () => {}) }));

const mongoose = (await import('mongoose')).default;
const { connectDB, requireDb, resetConnectionForTests } = await import('./mongodb');

describe('connectDB', () => {
  beforeEach(() => {
    resetConnectionForTests();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it('si falla no apaga el proceso y la siguiente llamada vuelve a intentarlo', async () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    const connect = vi
      .spyOn(mongoose, 'connect')
      .mockRejectedValueOnce(new Error('Server selection timed out'))
      .mockResolvedValueOnce(mongoose);

    await expect(connectDB()).resolves.toBe(false);
    expect(exit).not.toHaveBeenCalled();
    await expect(connectDB()).resolves.toBe(true);
    expect(connect).toHaveBeenCalledTimes(2);
  });

  it('varias peticiones a la vez comparten un solo intento de conexión', async () => {
    const connect = vi.spyOn(mongoose, 'connect').mockResolvedValue(mongoose);
    await Promise.all([connectDB(), connectDB(), connectDB()]);
    expect(connect).toHaveBeenCalledTimes(1);
  });
});

describe('requireDb', () => {
  beforeEach(() => {
    resetConnectionForTests();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  async function call() {
    const app = express();
    app.use(requireDb);
    app.get('/x', (_req, res) => res.json({ ok: true }));
    const server = app.listen(0);
    try {
      const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/x`);
      return { status: res.status, body: await res.json() };
    } finally {
      server.close();
    }
  }

  it('sin base responde 503 con un mensaje claro en vez de romper', async () => {
    vi.spyOn(mongoose, 'connect').mockRejectedValue(new Error('down'));
    const { status, body } = await call();
    expect(status).toBe(503);
    expect(body.message).toMatch(/Inténtalo de nuevo/);
  });

  it('con la base conectada deja pasar la petición', async () => {
    vi.spyOn(mongoose, 'connect').mockResolvedValue(mongoose);
    const { status, body } = await call();
    expect(status).toBe(200);
    expect(body).toEqual({ ok: true });
  });
});
