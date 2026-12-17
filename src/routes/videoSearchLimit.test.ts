// Cada búsqueda que llega a YouTube gasta 100 de las 10.000 unidades diarias de toda la app.
import express from 'express';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import User from '../models/Users';
import VideoSearchCache from '../models/VideoSearchCache';
import { signSessionToken } from '../utils/sessionToken';
import videoRoutes from './videoRoutes';
import { YOUTUBE_SEARCHES_PER_DAY } from '../services/videoSearchQuota';

let mongo: MongoMemoryServer;
let server: Server;
let baseUrl: string;
const realFetch = globalThis.fetch;
let youtubeCalls = 0;
let youtubeStatus = 200;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await VideoSearchCache.init();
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
  vi.stubEnv('YOUTUBE_API_KEY', 'clave-de-prueba');
  youtubeCalls = 0;
  youtubeStatus = 200;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    if (!url.startsWith('https://www.googleapis.com/')) return realFetch(input, init);
    youtubeCalls++;
    if (youtubeStatus !== 200) {
      return new Response(JSON.stringify({ error: { message: 'quotaExceeded', key: 'interno' } }), {
        status: youtubeStatus,
      });
    }
    return new Response(JSON.stringify({ items: [{ id: { videoId: `v${youtubeCalls}` } }] }), { status: 200 });
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const search = (token: string, name: string) =>
  realFetch(`${baseUrl}/api/videos?exerciseName=${encodeURIComponent(name)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });

const tokenFor = async (email: string) =>
  signSessionToken(await User.create({ username: email.split('@')[0], email, password: 'x' }));

describe('límite diario de búsquedas de videos', () => {
  it('cuenta solo las búsquedas que llegan a YouTube; pasado el límite responde 429 a esa cuenta', async () => {
    const ana = await tokenFor('ana@correo.com');
    for (let i = 0; i < YOUTUBE_SEARCHES_PER_DAY; i++) {
      expect((await search(ana, `Ejercicio ${i}`)).status).toBe(200);
    }
    // Lo que ya está en caché no gasta cuota y sigue funcionando.
    expect((await search(ana, 'Ejercicio 0')).status).toBe(200);
    expect(youtubeCalls).toBe(YOUTUBE_SEARCHES_PER_DAY);

    const blocked = await search(ana, 'Otro ejercicio');
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).message).toMatch(/búsquedas de videos/);
    expect(youtubeCalls).toBe(YOUTUBE_SEARCHES_PER_DAY);

    const bea = await tokenFor('bea@correo.com');
    expect((await search(bea, 'Otro ejercicio')).status).toBe(200);
  });

  it('si YouTube falla, la app no recibe su respuesta interna', async () => {
    youtubeStatus = 403;
    const res = await search(await tokenFor('cris@correo.com'), 'Dominadas');
    expect(res.status).toBe(502);
    const body = await res.json();
    expect(JSON.stringify(body)).not.toMatch(/quotaExceeded|interno/);
  });

  it('sin clave de YouTube responde un mensaje neutro', async () => {
    vi.stubEnv('YOUTUBE_API_KEY', '');
    vi.stubEnv('NEXT_PUBLIC_YOUTUBE_API_KEY', '');
    const res = await search(await tokenFor('dani@correo.com'), 'Remo');
    expect(res.status).toBe(503);
    expect(JSON.stringify(await res.json())).not.toMatch(/YOUTUBE_API_KEY/);
  });

  it.each([
    ['vacío', '   ', 'Faltan parámetros requeridos'],
    ['demasiado largo', 'a'.repeat(201), 'Nombre del ejercicio: máximo 200 caracteres'],
  ])('rechaza un nombre %s sin gastar cuota de YouTube', async (_label, name, message) => {
    const res = await search(await tokenFor(`eva${name.length}@correo.com`), name);
    expect(res.status).toBe(400);
    expect((await res.json()).message).toBe(message);
    expect(youtubeCalls).toBe(0);
    expect(await VideoSearchCache.countDocuments({ query: name.trim() })).toBe(0);
  });

  it('acepta un nombre de 200 caracteres', async () => {
    expect((await search(await tokenFor('fer@correo.com'), 'b'.repeat(200))).status).toBe(200);
  });
});
