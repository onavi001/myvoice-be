// Errores de la app en los dispositivos de los usuarios: se agrupan sin datos personales, el admin los ve y el
// aviso automático salta si aparece un error nuevo que se repite.
import express from 'express';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import ClientError, { CLIENT_ERROR_MAX_GROUPS } from '../models/ClientError';
import User from '../models/Users';
import { signSessionToken } from '../utils/sessionToken';
import adminRoutes from './adminRoutes';
import clientErrorRoutes from './clientErrorRoutes';
import healthRoutes from './healthRoutes';

let mongo: MongoMemoryServer;
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await ClientError.init();
  const app = express();
  app.use(express.json());
  app.use('/api/client-errors', clientErrorRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/health', healthRoutes);
  server = app.listen(0);
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.close();
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  vi.restoreAllMocks();
  await Promise.all([ClientError.deleteMany({}), User.deleteMany({})]);
});

const report = (overrides: Record<string, unknown> = {}) => ({
  message: "TypeError: Cannot read properties of undefined (reading 'sets')",
  stack:
    "TypeError: Cannot read properties of undefined (reading 'sets')\n" +
    '    at StarterLevelUpCard (https://myvoice-fit.netlify.app/assets/index-AbC12345.js?v=1:12:345)\n' +
    '    at renderWithHooks (https://myvoice-fit.netlify.app/assets/vendor-Zz99Yy88.js:1:2)',
  source: 'render',
  page: '/routine/65f0a1b2c3d4e5f678901234',
  platform: 'android',
  appVersion: '1.1.35',
  ...overrides,
});

const post = (body: unknown) =>
  fetch(`${baseUrl}/api/client-errors`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

let seq = 0;
const createUser = async (role: 'user' | 'admin') => {
  seq += 1;
  const user = await User.create({ username: `u${seq}`, email: `u${seq}@x.y`, password: 'x', role });
  return signSessionToken(user);
};

const authed = (path: string, token: string, method = 'GET') =>
  fetch(`${baseUrl}${path}`, { method, headers: { Authorization: `Bearer ${token}` } });

describe('POST /api/client-errors', () => {
  it('guarda el error con la ruta sin ids y el stack sin parámetros ni hashes de compilación', async () => {
    const res = await post(report());

    expect(res.status).toBe(204);
    const saved = await ClientError.find().lean();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      message: "TypeError: Cannot read properties of undefined (reading 'sets')",
      source: 'render',
      page: '/routine/:id',
      platform: 'android',
      appVersion: '1.1.35',
      count: 1,
    });
    expect(saved[0].stack).toContain('at StarterLevelUpCard (assets/index.js:12:345)');
    expect(saved[0].stack).not.toMatch(/v=1|AbC12345|netlify/);
  });

  it('quita correos, tokens y números largos del mensaje', async () => {
    await post(
      report({
        message:
          'Error: usuario ana.perez@correo.com token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abcDEF123_xyz tel 5512345678',
      })
    );

    const [saved] = await ClientError.find().lean();
    expect(saved.message).toBe('Error: usuario [correo] token [token] tel [n]');
  });

  it('agrupa el mismo error aunque cambie la ruta, el id o la versión, y guarda la última versión vista', async () => {
    await post(report());
    await post(report({ page: '/routine/65f0a1b2c3d4e5f678909999' }));
    await post(report({ appVersion: '1.1.36', page: '/progress' }));

    const saved = await ClientError.find().lean();
    expect(saved).toHaveLength(1);
    expect(saved[0].count).toBe(3);
    expect(saved[0].appVersion).toBe('1.1.36');
  });

  it('separa errores distintos y la misma falla en web y en Android', async () => {
    await post(report());
    await post(report({ platform: 'web' }));
    await post(report({ message: 'ReferenceError: foo is not defined', stack: '' }));

    expect(await ClientError.countDocuments()).toBe(3);
  });

  it('ignora lo que no es un informe válido sin dar pistas', async () => {
    const responses = await Promise.all([
      post({}),
      post(report({ message: '' })),
      post(report({ source: 'otro' })),
      post(report({ platform: 'ios' })),
      post(report({ message: { $ne: null } })),
      post(['no', 'objeto']),
    ]);

    expect(responses.map((r) => r.status)).toEqual([204, 204, 204, 204, 204, 204]);
    expect(await ClientError.countDocuments()).toBe(0);
  });

  it('recorta los textos largos', async () => {
    await post(report({ message: 'x'.repeat(5000), stack: 'y'.repeat(20000) }));

    const [saved] = await ClientError.find().lean();
    expect(saved.message.length).toBeLessThanOrEqual(300);
    expect((saved.stack ?? '').length).toBeLessThanOrEqual(1500);
  });

  it('no crea más grupos que el tope (cualquiera puede enviar informes)', async () => {
    const now = new Date();
    await ClientError.insertMany(
      Array.from({ length: CLIENT_ERROR_MAX_GROUPS }, (_, i) => ({
        key: `k${i}`,
        message: `m${i}`,
        source: 'error',
        page: '/',
        platform: 'web',
        count: 1,
        firstSeen: now,
        lastSeen: now,
      }))
    );
    await post(report());

    expect(await ClientError.countDocuments()).toBe(CLIENT_ERROR_MAX_GROUPS);
  });

  it('responde 204 aunque la base falle', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(ClientError, 'updateOne').mockRejectedValueOnce(new Error('db down'));

    const res = await post(report());

    expect(res.status).toBe(204);
  });
});

describe('GET/DELETE /api/admin/client-errors', () => {
  it('solo el admin ve los errores, los más recientes primero', async () => {
    await post(report());
    await post(report({ message: 'ReferenceError: foo is not defined', stack: '', platform: 'web' }));
    await ClientError.updateOne({ platform: 'android' }, { $set: { lastSeen: new Date(Date.now() - 60_000) } });

    const userRes = await authed('/api/admin/client-errors', await createUser('user'));
    expect(userRes.status).toBe(403);

    const res = await authed('/api/admin/client-errors', await createUser('admin'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.errors.map((e: { message: string }) => e.message)).toEqual([
      'ReferenceError: foo is not defined',
      "TypeError: Cannot read properties of undefined (reading 'sets')",
    ]);
    expect(body.data.errors[0]).toMatchObject({ platform: 'web', count: 1, source: 'render' });
    expect(body.data.errors[0]).not.toHaveProperty('key');
  });

  it('marcar como resuelto borra el grupo; si vuelve a pasar aparece como nuevo', async () => {
    await post(report());
    await post(report());
    const [saved] = await ClientError.find().lean();
    const admin = await createUser('admin');

    const res = await authed(`/api/admin/client-errors/${saved._id}`, admin, 'DELETE');
    expect(res.status).toBe(200);
    expect(await ClientError.countDocuments()).toBe(0);

    await post(report());
    const [again] = await ClientError.find().lean();
    expect(again.count).toBe(1);

    expect((await authed('/api/admin/client-errors/no-es-id', admin, 'DELETE')).status).toBe(400);
    expect((await authed(`/api/admin/client-errors/${saved._id}`, admin, 'DELETE')).status).toBe(404);
  });
});

describe('GET /api/health/client-errors', () => {
  const HOUR = 60 * 60 * 1000;

  it('da 200 si no hay errores nuevos que se repitan, sin mostrar los mensajes', async () => {
    await post(report());
    await post(report());

    const res = await fetch(`${baseUrl}/api/health/client-errors`);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data).toMatchObject({ ok: true, newRepeating: 0, active24h: 1, occurrences24h: 2 });
    expect(JSON.stringify(body)).not.toContain('Cannot read');
  });

  it('da 503 si un error aparecido en las últimas 24 h ya pasó 5 veces', async () => {
    for (let i = 0; i < 5; i += 1) await post(report());

    const res = await fetch(`${baseUrl}/api/health/client-errors`);
    const body = await res.json();
    expect(res.status).toBe(503);
    expect(body.data).toMatchObject({ ok: false, newRepeating: 1 });
  });

  it('no avisa por errores viejos que siguen pasando (ya se conocen)', async () => {
    const old = new Date(Date.now() - 3 * 24 * HOUR);
    await ClientError.create({
      key: 'viejo',
      message: 'm',
      source: 'error',
      page: '/',
      platform: 'web',
      count: 40,
      firstSeen: old,
      lastSeen: new Date(),
    });

    const res = await fetch(`${baseUrl}/api/health/client-errors`);
    expect(res.status).toBe(200);
    expect((await res.json()).data).toMatchObject({ ok: true, newRepeating: 0, active24h: 1 });
  });
});
