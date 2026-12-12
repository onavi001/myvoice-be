import jwt, { type SignOptions } from 'jsonwebtoken';
import { JWT_SECRET, SESSION_RENEW_THRESHOLD_SECONDS, SESSION_TOKEN_TTL } from '../config';

export type SessionTokenPayload = {
  userId: string;
  email: string;
  /** Ausente en tokens emitidos antes de introducir la expiración. */
  exp?: number;
  /** Versión de sesión del usuario al emitir el token. Ausente en tokens anteriores: cuenta como 0. */
  sv?: number;
};

type DecodedToken = SessionTokenPayload & { resetToken?: string };

export function signSessionToken(user: { _id: unknown; email: string; sessionVersion?: number }): string {
  return jwt.sign({ userId: String(user._id), email: user.email, sv: user.sessionVersion ?? 0 }, JWT_SECRET, {
    expiresIn: SESSION_TOKEN_TTL as SignOptions['expiresIn'],
  });
}

/**
 * Verifica un JWT de sesión. Devuelve null si es inválido, expiró o es un token de
 * restablecimiento de contraseña (firmado con el mismo secreto, pero no es una sesión).
 * Los tokens legacy sin `exp` siguen siendo válidos para no desloguear a nadie.
 */
export function verifySessionToken(token: string): SessionTokenPayload | null {
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as DecodedToken;
    if (decoded.resetToken || !decoded.userId) return null;
    return decoded;
  } catch {
    return null;
  }
}

/** True si el token es legacy (sin `exp`) o le queda menos del umbral de renovación. */
export function shouldRenewSessionToken(payload: SessionTokenPayload, nowMs = Date.now()): boolean {
  if (typeof payload.exp !== 'number') return true;
  const secondsLeft = payload.exp - Math.floor(nowMs / 1000);
  return secondsLeft < SESSION_RENEW_THRESHOLD_SECONDS;
}

/** True si el token se emitió con la versión de sesión vigente del usuario. */
export function isSessionVersionCurrent(payload: SessionTokenPayload, currentVersion: number | undefined): boolean {
  return (payload.sv ?? 0) === (currentVersion ?? 0);
}
