// "Olvidé mi contraseña" repetido: un correo por minuto como mucho para cada cuenta.
import express from 'express';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import User from '../models/Users';
import authRoutes from './authRoutes';

vi.mock('../utils/email', () => ({ sendEmail: vi.fn() }));
const { sendEmail } = await import('../utils/email');

let mongo: MongoMemoryServer;
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRoutes);
  server = app.listen(0);
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.close();
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  vi.mocked(sendEmail).mockClear();
  await User.deleteMany({});
  await User.create({ username: 'ana', email: 'ana@correo.com', password: await bcrypt.hash('secreta-1', 4) });
});

const forgot = () =>
  fetch(`${baseUrl}/api/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'ana@correo.com' }),
  });

describe('POST /api/auth/forgot-password repetido', () => {
  it('dentro del mismo minuto no manda otro correo y el primer enlace sigue valiendo', async () => {
    expect((await forgot()).status).toBe(200);
    const first = (await User.findOne({ email: 'ana@correo.com' }).lean())?.resetPasswordToken;

    const again = await forgot();

    // La misma respuesta: no revela nada distinto a quien lo intenta.
    expect(again.status).toBe(200);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect((await User.findOne({ email: 'ana@correo.com' }).lean())?.resetPasswordToken).toBe(first);
  });

  it('pasado el minuto se puede pedir otro', async () => {
    await forgot();
    // Como si el primero se hubiera pedido hace dos minutos.
    await User.updateOne(
      { email: 'ana@correo.com' },
      { $set: { resetPasswordExpires: new Date(Date.now() + 3_600_000 - 120_000) } }
    );

    await forgot();

    expect(sendEmail).toHaveBeenCalledTimes(2);
  });

  it('si el correo no se pudo enviar, se puede reintentar enseguida', async () => {
    vi.mocked(sendEmail).mockRejectedValueOnce(new Error('SMTP caído'));
    const failed = await forgot();
    expect(failed.status).toBe(500);
    expect((await failed.json()).message).toBe('No se pudo enviar el correo. Inténtalo de nuevo en unos minutos.');

    expect((await forgot()).status).toBe(200);

    expect(sendEmail).toHaveBeenCalledTimes(2);
  });
});
