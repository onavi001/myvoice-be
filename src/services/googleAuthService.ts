import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { GOOGLE_CLIENT_IDS } from '../config';
import User from '../models/Users';
import { emailFilter } from '../utils/emailLookup';
import { verifyGoogleIdToken } from '../utils/googleIdToken';
import { signSessionToken } from '../utils/sessionToken';
import type { ServiceResult } from './serviceResult';

const USERNAME_MAX = 80;

export const isGoogleLoginEnabled = () => GOOGLE_CLIENT_IDS.length > 0;

function usernameFor(name: string, email: string): string {
  const base = name.trim() || email.split('@')[0];
  return base.slice(0, USERNAME_MAX);
}

/**
 * Entra con Google. Si no hay cuenta con ese correo (verificado por Google), la crea con una contraseña
 * aleatoria: luego puede ponerse una con "¿Olvidaste tu contraseña?". Si ya existe, entra en ella.
 */
export async function loginWithGoogle(
  idToken: string
): Promise<ServiceResult<{ token: string; user: unknown; created: boolean }>> {
  const identity = await verifyGoogleIdToken(idToken, GOOGLE_CLIENT_IDS);
  if (!identity || !identity.emailVerified) {
    return { ok: false, status: 401, message: 'No pudimos verificar tu cuenta de Google. Inténtalo de nuevo.' };
  }

  const email = identity.email.trim().toLowerCase();
  let user = await User.findOne({ email: emailFilter(email) }).select('+sessionVersion');
  let created = false;
  if (!user) {
    const password = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10);
    try {
      user = await User.create({ username: usernameFor(identity.name, email), email, password });
      created = true;
    } catch (error) {
      // Dos peticiones a la vez con el mismo correo: la otra ya la creó.
      if ((error as { code?: number })?.code !== 11000) throw error;
      user = await User.findOne({ email: emailFilter(email) }).select('+sessionVersion');
      if (!user) throw error;
    }
  }

  const token = signSessionToken(user);
  const safeUser = user.toObject();
  delete (safeUser as Partial<typeof safeUser>).password;
  delete (safeUser as Partial<typeof safeUser>).sessionVersion;
  return { ok: true, data: { token, user: safeUser, created } };
}
