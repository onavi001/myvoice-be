import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import User from '../models/Users';
import { APP_URL, JWT_SECRET } from '../config';
import { sendEmail } from '../utils/email';
import { emailFilter } from '../utils/emailLookup';
import {
  isSessionVersionCurrent,
  shouldRenewSessionToken,
  signSessionToken,
  verifySessionToken,
} from '../utils/sessionToken';

type ServiceResult<T> = { ok: true; data: T } | { ok: false; status: number; message: string };

export async function loginUser(
  email: string,
  password: string
): Promise<ServiceResult<{ token: string; user: unknown }>> {
  // Mismo mensaje si el correo no existe o la contraseña no coincide: no revela qué correos están registrados.
  // Primero el correo exacto; si no, sin distinguir mayúsculas (cuentas antiguas guardadas tal como se escribieron).
  const user =
    (await User.findOne({ email }).select('+sessionVersion')) ??
    (await User.findOne({ email: emailFilter(email) }).select('+sessionVersion'));
  const isMatch = user ? await bcrypt.compare(password, user.password) : false;
  if (!user || !isMatch) return { ok: false, status: 401, message: 'Correo o contraseña incorrectos' };

  const token = signSessionToken(user);
  const safeUser = user.toObject();
  delete (safeUser as Partial<typeof safeUser>).password;
  delete (safeUser as Partial<typeof safeUser>).sessionVersion;
  return { ok: true, data: { token, user: safeUser } };
}

/**
 * Verifica la sesión y, si el token está por expirar (o es legacy sin expiración),
 * devuelve uno nuevo en `token` para que el cliente lo reemplace.
 */
export async function verifyAuthToken(token: string): Promise<ServiceResult<{ user: unknown; token?: string }>> {
  const payload = verifySessionToken(token);
  if (!payload) return { ok: false, status: 401, message: 'Token inválido' };

  const found = await User.findById(payload.userId).select('-password +sessionVersion').lean();
  if (!found) return { ok: false, status: 404, message: 'Usuario no encontrado' };
  const { sessionVersion, ...user } = found;
  if (!isSessionVersionCurrent(payload, sessionVersion)) {
    return { ok: false, status: 401, message: 'La sesión se cerró. Inicia sesión de nuevo.' };
  }

  if (shouldRenewSessionToken(payload)) {
    return { ok: true, data: { user, token: signSessionToken(found) } };
  }
  return { ok: true, data: { user } };
}

const RESET_TOKEN_TTL_MS = 3_600_000;
/** Pedirlo varias veces seguidas no manda más correos: así nadie llena el buzón de otro ni agota el envío de la app. */
const RESET_EMAIL_COOLDOWN_MS = 60_000;

export async function issueResetPassword(email: string): Promise<ServiceResult<null>> {
  const user = await User.findOne({ email: emailFilter(email) });
  if (!user) return { ok: true, data: null };

  // La misma respuesta que si se enviara: el enlace anterior sigue valiendo.
  const issuedAt = user.resetPasswordExpires ? user.resetPasswordExpires.getTime() - RESET_TOKEN_TTL_MS : 0;
  if (Date.now() - issuedAt < RESET_EMAIL_COOLDOWN_MS) return { ok: true, data: null };

  const resetToken = crypto.randomBytes(32).toString('hex');
  const resetPasswordToken = jwt.sign({ userId: user._id, resetToken }, JWT_SECRET, { expiresIn: '1h' });
  user.resetPasswordToken = resetPasswordToken;
  user.resetPasswordExpires = new Date(Date.now() + RESET_TOKEN_TTL_MS);
  await user.save();

  const resetUrl = `${APP_URL}/auth/reset-password?token=${resetPasswordToken}`;
  const emailContent = `
      <h1>Restablecer tu contraseña</h1>
      <p>Haz clic en el siguiente enlace para restablecer tu contraseña:</p>
      <a href="${resetUrl}">${resetUrl}</a>
      <p>Este enlace expira en 1 hora.</p>
    `;
  try {
    await sendEmail({
      to: user.email,
      subject: 'Restablecimiento de contraseña',
      html: emailContent,
    });
  } catch (error) {
    // Sin correo enviado no hay espera: quien lo reintente debe poder recibirlo.
    await User.updateOne({ _id: user._id }, { $unset: { resetPasswordToken: 1, resetPasswordExpires: 1 } });
    throw error;
  }
  return { ok: true, data: null };
}

export async function updatePasswordWithResetToken(token: string, password: string): Promise<ServiceResult<null>> {
  let decoded;
  try {
    decoded = jwt.verify(token, JWT_SECRET) as { userId: string; resetToken: string };
  } catch {
    return { ok: false, status: 400, message: 'Token inválido o expirado' };
  }

  const user = await User.findOne({
    _id: decoded.userId,
    resetPasswordToken: token,
    resetPasswordExpires: { $gt: Date.now() },
  }).select('+sessionVersion');
  if (!user) return { ok: false, status: 400, message: 'Token inválido o expirado' };

  user.password = await bcrypt.hash(password, 10);
  user.sessionVersion = (user.sessionVersion ?? 0) + 1; // cierra las sesiones abiertas
  user.resetPasswordToken = undefined;
  user.resetPasswordExpires = undefined;
  await user.save();
  return { ok: true, data: null };
}
