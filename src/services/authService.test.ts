import jwt from 'jsonwebtoken';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const findById = vi.fn();
vi.mock('../models/Users', () => ({
  default: { findById: (...args: unknown[]) => findById(...args) },
}));
vi.mock('../utils/email', () => ({ sendEmail: vi.fn() }));

const { verifyAuthToken } = await import('./authService');

const SECRET = 'test-secret';
const dbUser = { _id: '507f1f77bcf86cd799439011', email: 'user@example.com', role: 'user' };

const mockUser = (user: unknown) => findById.mockReturnValue({ select: () => ({ lean: async () => user }) });

describe('verifyAuthToken', () => {
  beforeEach(() => findById.mockReset());

  it('no devuelve token nuevo si al actual le queda tiempo', async () => {
    mockUser(dbUser);
    const token = jwt.sign({ userId: dbUser._id, email: dbUser.email }, SECRET, { expiresIn: '30d' });
    const result = await verifyAuthToken(token);
    expect(result).toEqual({ ok: true, data: { user: dbUser } });
  });

  it('renueva tokens legacy sin expiración', async () => {
    mockUser(dbUser);
    const legacy = jwt.sign({ userId: dbUser._id, email: dbUser.email }, SECRET);
    const result = await verifyAuthToken(legacy);
    expect(result.ok).toBe(true);
    const renewed = result.ok ? result.data.token : undefined;
    expect(renewed).toBeTypeOf('string');
    expect((jwt.verify(renewed!, SECRET) as jwt.JwtPayload).exp).toBeTypeOf('number');
  });

  it('renueva tokens a los que les quedan menos de 7 días', async () => {
    mockUser(dbUser);
    const token = jwt.sign({ userId: dbUser._id, email: dbUser.email }, SECRET, { expiresIn: '2d' });
    const result = await verifyAuthToken(token);
    expect(result.ok && result.data.token).toBeTruthy();
  });

  it('responde 404 si el usuario ya no existe', async () => {
    mockUser(null);
    const token = jwt.sign({ userId: dbUser._id, email: dbUser.email }, SECRET, { expiresIn: '30d' });
    expect(await verifyAuthToken(token)).toEqual({ ok: false, status: 404, message: 'Usuario no encontrado' });
  });

  it('responde 401 con un token de reset sin consultar la base de datos', async () => {
    const reset = jwt.sign({ userId: dbUser._id, resetToken: 'x' }, SECRET, { expiresIn: '1h' });
    expect(await verifyAuthToken(reset)).toEqual({ ok: false, status: 401, message: 'Token inválido' });
    expect(findById).not.toHaveBeenCalled();
  });
});
