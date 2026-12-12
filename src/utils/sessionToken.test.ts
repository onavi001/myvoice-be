import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { isSessionVersionCurrent, shouldRenewSessionToken, signSessionToken, verifySessionToken } from './sessionToken';

const SECRET = 'test-secret';
const user = { _id: '507f1f77bcf86cd799439011', email: 'user@example.com' };
const DAY = 24 * 60 * 60;

describe('signSessionToken', () => {
  it('emite un token con userId, email y expiración de 30 días', () => {
    const payload = jwt.verify(signSessionToken(user), SECRET) as jwt.JwtPayload;
    expect(payload.userId).toBe(user._id);
    expect(payload.email).toBe(user.email);
    expect(payload.exp! - payload.iat!).toBe(30 * DAY);
  });
});

describe('verifySessionToken', () => {
  it('acepta un token de sesión válido', () => {
    expect(verifySessionToken(signSessionToken(user))?.userId).toBe(user._id);
  });

  it('acepta tokens legacy sin expiración', () => {
    const legacy = jwt.sign({ userId: user._id, email: user.email }, SECRET);
    const payload = verifySessionToken(legacy);
    expect(payload?.userId).toBe(user._id);
    expect(payload?.exp).toBeUndefined();
  });

  it('rechaza tokens expirados', () => {
    const expired = jwt.sign({ userId: user._id, email: user.email }, SECRET, { expiresIn: -10 });
    expect(verifySessionToken(expired)).toBeNull();
  });

  it('rechaza tokens firmados con otro secreto', () => {
    const forged = jwt.sign({ userId: user._id, email: user.email }, 'otro-secreto');
    expect(verifySessionToken(forged)).toBeNull();
  });

  it('rechaza tokens de restablecimiento de contraseña', () => {
    const reset = jwt.sign({ userId: user._id, resetToken: 'abc' }, SECRET, { expiresIn: '1h' });
    expect(verifySessionToken(reset)).toBeNull();
  });

  it('rechaza basura', () => {
    expect(verifySessionToken('no-es-un-jwt')).toBeNull();
  });
});

describe('shouldRenewSessionToken', () => {
  const now = Date.UTC(2026, 0, 1);
  const nowSec = Math.floor(now / 1000);

  it('renueva tokens legacy sin exp', () => {
    expect(shouldRenewSessionToken({ userId: 'u', email: 'e' }, now)).toBe(true);
  });

  it('renueva si quedan menos de 7 días', () => {
    expect(shouldRenewSessionToken({ userId: 'u', email: 'e', exp: nowSec + 6 * DAY }, now)).toBe(true);
  });

  it('no renueva si quedan 7 días o más', () => {
    expect(shouldRenewSessionToken({ userId: 'u', email: 'e', exp: nowSec + 7 * DAY }, now)).toBe(false);
    expect(shouldRenewSessionToken({ userId: 'u', email: 'e', exp: nowSec + 29 * DAY }, now)).toBe(false);
  });
});

describe('versión de sesión', () => {
  it('el token lleva la versión de sesión del usuario (0 por defecto)', () => {
    expect((jwt.verify(signSessionToken(user), SECRET) as jwt.JwtPayload).sv).toBe(0);
    expect((jwt.verify(signSessionToken({ ...user, sessionVersion: 3 }), SECRET) as jwt.JwtPayload).sv).toBe(3);
  });

  it('un token sin sv equivale a la versión 0', () => {
    expect(isSessionVersionCurrent({ userId: 'u', email: 'e' }, undefined)).toBe(true);
    expect(isSessionVersionCurrent({ userId: 'u', email: 'e' }, 0)).toBe(true);
    expect(isSessionVersionCurrent({ userId: 'u', email: 'e' }, 1)).toBe(false);
    expect(isSessionVersionCurrent({ userId: 'u', email: 'e', sv: 2 }, 2)).toBe(true);
  });
});
