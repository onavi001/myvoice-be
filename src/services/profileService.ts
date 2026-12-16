import bcrypt from 'bcryptjs';
import User from '../models/Users';
import { signSessionToken } from '../utils/sessionToken';
import { parseGoals } from '../utils/goals';
import { emailFilter, normalizeEmail } from '../utils/emailLookup';
import type { UpdateProfileInput } from '../validators/profileValidators';

type ServiceError = { ok: false; status: number; message: string };
type ServiceOk<T> = { ok: true; data: T };
type ServiceResult<T> = ServiceOk<T> | ServiceError;

export async function getProfileService(userId: string): Promise<ServiceResult<unknown>> {
  const user = await User.findById(userId).select('-password');
  if (!user) return { ok: false, status: 404, message: 'Usuario no encontrado' };
  return { ok: true, data: user };
}

export async function updateProfileService(
  userId: string,
  payload: UpdateProfileInput
): Promise<ServiceResult<unknown>> {
  const { username, password, oldPassword, bio, goals, notes } = payload;
  const email = payload.email ? normalizeEmail(payload.email) : payload.email;
  const user = await User.findById(userId).select('+sessionVersion');
  if (!user) return { ok: false, status: 404, message: 'Usuario no encontrado' };

  if (email && email !== normalizeEmail(user.email)) {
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
