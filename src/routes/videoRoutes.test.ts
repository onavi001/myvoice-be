import express from 'express';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import User from '../models/Users';
import Video from '../models/Video';
import { signSessionToken } from '../utils/sessionToken';
import videoRoutes from './videoRoutes';

let mongo: MongoMemoryServer;
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  const app = express();
  app.use(express.json());
  app.use('/api/videos', videoRoutes);
  server = app.listen(0);
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.close();
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Video.deleteMany({})]);
});

async function tokenFor(role: 'user' | 'admin') {
  const user = await User.create({ username: role, email: `${role}@x.y`, password: 'x', role });
  return signSessionToken(user);
}

const call = (method: string, path: string, token: string, body?: unknown) =>
  fetch(`${baseUrl}/api/videos${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });

describe('videos compartidos', () => {
  it('un usuario normal no puede editar ni borrar videos', async () => {
    const video = await Video.create({ url: 'https://youtu.be/a', isCurrent: true });
    const token = await tokenFor('user');

    expect((await call('PUT', `/${video.id}`, token, { url: 'https://evil.example', isCurrent: true })).status).toBe(
      403
    );
    expect((await call('DELETE', `/${video.id}`, token)).status).toBe(403);
    expect((await Video.findById(video.id).lean())!.url).toBe('https://youtu.be/a');
  });

  it('un usuario normal puede seguir creando videos', async () => {
    const token = await tokenFor('user');
    const res = await call('POST', '', token, { url: 'https://youtu.be/b', isCurrent: true });
    expect(res.status).toBe(201);
  });

  it('un admin puede editar videos', async () => {
    const video = await Video.create({ url: 'https://youtu.be/a', isCurrent: true });
    const token = await tokenFor('admin');
    expect((await call('PUT', `/${video.id}`, token, { url: 'https://youtu.be/c', isCurrent: false })).status).toBe(
      200
    );
  });
});
