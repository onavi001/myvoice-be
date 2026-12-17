// Cada mensaje del chatbot es una llamada a la IA: un usuario no puede mandar mensajes sin límite.
import express from 'express';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import User from '../models/Users';
import { signSessionToken } from '../utils/sessionToken';

vi.mock('../services/chatBotService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/chatBotService')>()),
  generateChatBotReply: vi.fn(async () => 'Respuesta'),
}));
const { default: chatBotRoutes } = await import('./chatBotRoutes');
const { CHATBOT_MESSAGES_PER_HOUR } = await import('../middleware/chatBotLimiter');

let mongo: MongoMemoryServer;
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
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

const ask = (token: string) =>
  fetch(`${baseUrl}/api/chatBot`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ prompt: '¿Qué entreno hoy?' }),
  });

const tokenFor = async (email: string) =>
  signSessionToken(await User.create({ username: email.split('@')[0], email, password: 'x' }));

describe('límite de mensajes del chatbot', () => {
  it('pasado el límite por hora responde 429 a esa cuenta, no a las demás', async () => {
    const ana = await tokenFor('ana@correo.com');
    for (let i = 0; i < CHATBOT_MESSAGES_PER_HOUR; i++) {
      expect((await ask(ana)).status).toBe(200);
    }
    const blocked = await ask(ana);
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).message).toMatch(/mensajes/);

    const bea = await tokenFor('bea@correo.com');
    expect((await ask(bea)).status).toBe(200);
  });
});
