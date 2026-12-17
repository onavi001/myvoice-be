import bcrypt from 'bcryptjs';
import User from '../models/Users';
import { signSessionToken } from '../utils/sessionToken';
import { parseGoals } from '../utils/goals';
import { emailFilter, normalizeEmail } from '../utils/emailLookup';
import type { UpdateProfileInput } from '../validators/profileValidators';
import { EMAIL_PATTERN, EMAIL_RULE_MESSAGE } from '../validators/authValidators';

type ServiceError = { ok: false; status: number; message: string };
type ServiceOk<T> = { ok: true; data: T };
type ServiceResult<T> = ServiceOk<T> | ServiceError;

export async function getProfileService(userId: string): Promise<ServiceResult<unknown>> {
  const user = await User.findById(userId).select('-password');
  if (!user) return { ok: false, status: 404, message: 'Usuario no encontrado' };
  return { ok: true, data: user };
}

const MAX_USERNAME_LENGTH = 80;
const MAX_EMAIL_LENGTH = 254;

export async function updateProfileService(
  userId: string,
  payload: UpdateProfileInput
): Promise<ServiceResult<unknown>> {
  const { password, oldPassword, bio, goals, notes } = payload;
  // Un nombre en blanco no cambia el actual.
  const username = payload.username?.trim();
  const email = payload.email ? normalizeEmail(payload.email) : payload.email;
  const user = await User.findById(userId).select('+sessionVersion');
  if (!user) return { ok: false, status: 404, message: 'Usuario no encontrado' };

  // Las reglas se aplican solo a lo que cambia: un nombre o correo antiguos que no las cumplen no impiden
  // guardar el resto del perfil.
  if (username && username !== user.username && username.length > MAX_USERNAME_LENGTH) {
    return { ok: false, status: 400, message: `El nombre no puede exceder ${MAX_USERNAME_LENGTH} caracteres` };
  }

  if (email && email !== normalizeEmail(user.email)) {
    if (email.length > MAX_EMAIL_LENGTH || !EMAIL_PATTERN.test(email)) {
      return { ok: false, status: 400, message: EMAIL_RULE_MESSAGE };
    }
    // El correo sirve para restablecer la contraseña: con solo una sesión abierta (un móvil prestado o robado)
    // se podría cambiar y quedarse con la cuenta. Por eso se pide la contraseña actual.
    if (!oldPassword) {
      return { ok: false, status: 400, message: 'Escribe tu contraseña actual para cambiar el correo' };
    }
    if (!(await bcrypt.compare(oldPassword, user.password))) {
      return { ok: false, status: 400, message: 'La contraseña actual es incorrecta' };
    }
    const existingUser = await User.findOne({ email: emailFilter(email), _id: { $ne: userId } });
    if (existingUser) return { ok: false, status: 400, message: 'El correo ya está en uso' };
  }

  if (password) {
    if (!oldPassword) return { ok: false, status: 400, message: 'La contraseña anterior es obligatoria' };
    const isPasswordValid = await bcrypt.compare(oldPassword, user.password);
    if (!isPasswordValid) return { ok: false, status: 400, message: 'La contraseña anterior es incorrecta' };
    user.password = await bcrypt.hash(password, 10);
    user.sessionVersion = (user.sessionVersion ?? 0) + 1; // cierra las demás sesiones
  }

  if (username) user.username = username;
  if (email) user.email = email;
  if (bio !== undefined) user.bio = bio ?? undefined;
  if (user.role === 'user') {
    if (goals !== undefined) user.goals = goals == null ? undefined : parseGoals(goals);
    if (notes !== undefined) user.notes = notes ?? undefined;
  }

  await user.save();
  const { password: _password, sessionVersion: _sessionVersion, ...userData } = user.toObject();
  // Al cambiar la contraseña, este dispositivo sigue conectado con un token nuevo.
  if (password) return { ok: true, data: { ...userData, token: signSessionToken(user) } };
  return { ok: true, data: userData };
}
