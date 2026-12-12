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
    const res = await call('POST', '', token, { url: 'https://youtu.be/bbbbbbbbbbb', isCurrent: true });
    expect(res.status).toBe(201);
  });

  it('un admin puede editar videos', async () => {
    const video = await Video.create({ url: 'https://youtu.be/a', isCurrent: true });
    const token = await tokenFor('admin');
    expect(
      (await call('PUT', `/${video.id}`, token, { url: 'https://youtu.be/ccccccccccc', isCurrent: false })).status
    ).toBe(200);
    expect((await Video.findById(video.id).lean())!.url).toBe('https://www.youtube.com/embed/ccccccccccc');
  });
});

describe('URLs de video', () => {
  it('rechaza URLs que no son un video de YouTube o un archivo de video, sin crear nada', async () => {
    const token = await tokenFor('user');
    for (const url of [
      undefined,
      '',
      'no es una url',
      'https://sitio-raro.com/pagina?ref=youtube.com',
      'javascript:alert(1)//youtube.com',
      'ftp://ejemplo.com/video.mp4',
      'https://youtu.be/corto',
      'https://www.youtube.com/watch?v=aaaaaaaaaaa"><script>',
      'https://ejemplo.com/video.avi',
    ]) {
      const res = await call('POST', '', token, { url, isCurrent: false });
      expect(res.status, String(url)).toBe(400);
    }
    const res = await call('POST', '', token, { url: 'https://evil.example', isCurrent: false });
    expect(((await res.json()) as { message: string }).message).toBe(
      'Ingresa una URL válida (YouTube o .mp4, .webm, .ogg)'
    );
    expect(await Video.countDocuments()).toBe(0);
  });

  it('guarda los enlaces de YouTube en su versión embebible y los archivos tal cual', async () => {
    const token = await tokenFor('user');
    const saved: string[] = [];
    for (const url of [
      'https://www.youtube.com/watch?v=aaaaaaaaaaa&t=30',
      'https://youtube.com/shorts/bbbbbbbbbbb',
      'https://www.youtube.com/embed/ccccccccccc',
      'https://ejemplo.com/clips/sentadilla.mp4?v=2',
    ]) {
      const res = await call('POST', '', token, { url, isCurrent: false });
      expect(res.status).toBe(201);
      saved.push(((await res.json()) as { data: { url: string } }).data.url);
    }
    expect(saved).toEqual([
      'https://www.youtube.com/embed/aaaaaaaaaaa',
      'https://www.youtube.com/embed/bbbbbbbbbbb',
      'https://www.youtube.com/embed/ccccccccccc',
      'https://ejemplo.com/clips/sentadilla.mp4?v=2',
    ]);
  });

  it('un admin tampoco puede guardar una URL inválida', async () => {
    const video = await Video.create({ url: 'https://www.youtube.com/embed/aaaaaaaaaaa', isCurrent: true });
    const token = await tokenFor('admin');
    expect((await call('PUT', `/${video.id}`, token, { url: 'https://evil.example' })).status).toBe(400);
    expect((await Video.findById(video.id).lean())!.url).toBe('https://www.youtube.com/embed/aaaaaaaaaaa');
  });
});
