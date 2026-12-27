// Cada mensaje del chatbot es una llamada a la IA y el cupo de Groq es de toda la app: cada cuenta tiene un tope
// de mensajes cada 24 horas, guardado en la base (en Vercel la memoria no se comparte entre instancias).
import express from 'express';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import ChatBotUsage from '../models/ChatBotUsage';
import User from '../models/Users';
import { signSessionToken } from '../utils/sessionToken';

vi.mock('../services/chatBotService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/chatBotService')>()),
  generateChatBotReply: vi.fn(async () => 'Respuesta'),
}));
const { default: chatBotRoutes } = await import('./chatBotRoutes');
const { CHATBOT_MESSAGES_PER_DAY } = await import('../middleware/chatBotDailyLimit');
const { generateChatBotReply } = await import('../services/chatBotService');

let mongo: MongoMemoryServer;
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await ChatBotUsage.syncIndexes();
  const app = express();
  app.use(express.json());
  app.use('/api/chatBot', chatBotRoutes);
  server = app.listen(0);
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.close();
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await Promise.all([ChatBotUsage.deleteMany({}), User.deleteMany({})]);
  vi.mocked(generateChatBotReply).mockClear();
});

const ask = (token: string) =>
  fetch(`${baseUrl}/api/chatBot`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ prompt: '¿Qué entreno hoy?' }),
  });

let seq = 0;
const userWithToken = async () => {
  seq += 1;
  const user = await User.create({ username: `chat${seq}`, email: `chat${seq}@correo.com`, password: 'x' });
  return { user, token: signSessionToken(user) };
};

describe('límite diario de mensajes del chatbot', () => {
  it('son 30 mensajes cada 24 horas', () => {
    expect(CHATBOT_MESSAGES_PER_DAY).toBe(30);
  });

  it('pasado el límite responde 429 sin llamar a la IA, solo a esa cuenta', async () => {
    const ana = await userWithToken();
    for (let i = 0; i < CHATBOT_MESSAGES_PER_DAY; i++) {
      expect((await ask(ana.token)).status).toBe(200);
    }
    const blocked = await ask(ana.token);
    expect(blocked.status).toBe(429);
    const body = await blocked.json();
    expect(body.error).toBe('CHATBOT_DAILY_LIMIT_EXCEEDED');
    expect(body.message).toBe(
      'Llegaste al límite de 30 mensajes al día con el asistente. Podrás volver a escribirle en 24 horas.'
    );
    expect(generateChatBotReply).toHaveBeenCalledTimes(CHATBOT_MESSAGES_PER_DAY);

    const bea = await userWithToken();
    expect((await ask(bea.token)).status).toBe(200);
  });

  it('el aviso dice cuántas horas faltan y pasadas 24 horas desde el primer mensaje vuelve a dejar escribir', async () => {
    const ana = await userWithToken();
    const fiveHoursAgo = new Date(Date.now() - 5 * 60 * 60 * 1000 - 60_000);
    await ChatBotUsage.create({ userId: ana.user._id, windowStart: fiveHoursAgo, count: CHATBOT_MESSAGES_PER_DAY });
    const blocked = await ask(ana.token);
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).message).toContain('Podrás volver a escribirle en 19 horas.');

    await ChatBotUsage.updateOne(
      { userId: ana.user._id },
      { $set: { windowStart: new Date(Date.now() - 24 * 60 * 60 * 1000 - 1000) } }
    );
    expect((await ask(ana.token)).status).toBe(200);
    expect(await ChatBotUsage.findOne({ userId: ana.user._id }).lean()).toMatchObject({ count: 1 });
  });

  it('en la última hora dice que falta menos de una hora', async () => {
    const ana = await userWithToken();
    const almostDay = new Date(Date.now() - 23.5 * 60 * 60 * 1000);
    await ChatBotUsage.create({ userId: ana.user._id, windowStart: almostDay, count: CHATBOT_MESSAGES_PER_DAY });
    expect((await (await ask(ana.token)).json()).message).toContain('Podrás volver a escribirle en menos de una hora.');
  });

  it('mensajes a la vez no se cuelan por encima del límite', async () => {
    const ana = await userWithToken();
    const results = await Promise.all(Array.from({ length: CHATBOT_MESSAGES_PER_DAY + 10 }, () => ask(ana.token)));
    const statuses = results.map((r) => r.status);
    expect(statuses.filter((s) => s === 200)).toHaveLength(CHATBOT_MESSAGES_PER_DAY);
    expect(statuses.filter((s) => s === 429)).toHaveLength(10);
  });

  it('si la base falla deja pasar el mensaje (mejor eso que dejar el chat sin servicio)', async () => {
    const ana = await userWithToken();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const spy = vi.spyOn(ChatBotUsage, 'findOneAndUpdate').mockRejectedValueOnce(new Error('db caída'));
    expect((await ask(ana.token)).status).toBe(200);
    spy.mockRestore();
  });
});
