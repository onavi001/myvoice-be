import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import VideoSearchCache from '../models/VideoSearchCache';
import { searchVideosService } from './videoService';

let mongo: MongoMemoryServer;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await VideoSearchCache.init();
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  vi.stubEnv('YOUTUBE_API_KEY', 'clave-de-prueba');
  await VideoSearchCache.deleteMany({});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const youtubeAnswers = (...ids: string[]) =>
  vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(
      async () => new Response(JSON.stringify({ items: ids.map((videoId) => ({ id: { videoId } })) }), { status: 200 })
    );

describe('caché de búsquedas de videos', () => {
  it('la misma búsqueda no vuelve a gastar cuota de YouTube, aunque cambien mayúsculas o espacios', async () => {
    const fetchSpy = youtubeAnswers('aaa', 'bbb');

    const first = await searchVideosService('Sentadilla búlgara');
    const second = await searchVideosService('  sentadilla   BÚLGARA ');

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(first).toEqual({
      ok: true,
      data: [
        { url: 'https://www.youtube.com/embed/aaa', isCurrent: true },
        { url: 'https://www.youtube.com/embed/bbb', isCurrent: false },
      ],
    });
    expect(second).toEqual(first);
  });

  it('otra búsqueda sí consulta a YouTube', async () => {
    const fetchSpy = youtubeAnswers('aaa');
    await searchVideosService('Sentadilla');
    await searchVideosService('Peso muerto');
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('un error de YouTube no se guarda: la próxima vez se vuelve a intentar', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('quotaExceeded', { status: 403 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [{ id: { videoId: 'ccc' } }] }), { status: 200 }));

    expect((await searchVideosService('Remo')).ok).toBe(false);
    const retry = await searchVideosService('Remo');

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(retry).toEqual({ ok: true, data: [{ url: 'https://www.youtube.com/embed/ccc', isCurrent: true }] });
  });

  it('las búsquedas guardadas caducan solas', async () => {
    const indexes = await VideoSearchCache.collection.indexes();
    expect(indexes.find((index) => index.key.createdAt === 1)?.expireAfterSeconds).toBe(30 * 24 * 60 * 60);
  });
});
