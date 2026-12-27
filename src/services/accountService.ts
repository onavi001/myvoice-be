// Borrado de la cuenta desde la app (Google Play exige poder hacerlo sin escribir a soporte).
import bcrypt from 'bcryptjs';
import { GOOGLE_CLIENT_IDS } from '../config';
import AdminCoachRequest from '../models/AdminCoachRequest';
import AiUsage from '../models/AiUsage';
import AppFeedback from '../models/AppFeedback';
import ChallengeEnrollment from '../models/ChallengeEnrollment';
import HandsFreeUser from '../models/HandsFreeUser';
import ChatBotUsage from '../models/ChatBotUsage';
import StarterGraduation from '../models/StarterGraduation';
import CoachRequest from '../models/CoachRequest';
import Day from '../models/Day';
import Exercise from '../models/Exercise';
import Progress from '../models/Progress';
import Routine from '../models/Routine';
import User from '../models/Users';
import { verifyGoogleIdToken } from '../utils/googleIdToken';
import type { DeleteAccountConfirmation } from '../validators/profileValidators';
import { releaseCoachLinks } from './coachHelpers';
import type { ServiceResult } from './serviceResult';

/** Comprueba la confirmación: la contraseña, o un token de Google verificado del mismo correo. */
async function checkConfirmation(
  user: { email: string; password: string },
  confirmation: DeleteAccountConfirmation
): Promise<ServiceResult<null>> {
  if ('password' in confirmation) {
    return (await bcrypt.compare(confirmation.password, user.password))
      ? { ok: true, data: null }
      : { ok: false, status: 400, message: 'La contraseña es incorrecta' };
  }
  const identity = await verifyGoogleIdToken(confirmation.googleIdToken, GOOGLE_CLIENT_IDS);
  if (!identity || !identity.emailVerified) {
    return { ok: false, status: 401, message: 'No pudimos verificar tu cuenta de Google. Inténtalo de nuevo.' };
  }
  if (identity.email.trim().toLowerCase() !== user.email.trim().toLowerCase()) {
    return { ok: false, status: 400, message: 'Esa cuenta de Google no es la de este usuario' };
  }
  return { ok: true, data: null };
}

/**
 * Borra la cuenta y todo lo suyo: rutinas propias (con sus días y ejercicios), progreso, uso de IA, comentarios y
 * solicitudes. Pide la contraseña (o volver a elegir la cuenta en Google) para que una sesión abierta en un
 * teléfono ajeno no baste.
 * Si era coach, sus clientes quedan libres y conservan las rutinas que les asignó. Los videos no se borran: se
 * comparten entre ejercicios. El último admin no puede borrarse, como no puede quitarse el rol.
 */
export async function deleteAccountService(
  userId: string,
  confirmation: DeleteAccountConfirmation
): Promise<ServiceResult<{ deleted: true }>> {
  const user = await User.findById(userId);
  if (!user) return { ok: false, status: 404, message: 'Usuario no encontrado' };
  const confirmed = await checkConfirmation(user, confirmation);
  if (!confirmed.ok) return confirmed;
  if (user.role === 'admin' && (await User.countDocuments({ role: 'admin' })) <= 1) {
    return {
      ok: false,
      status: 409,
      message: 'Eres el único administrador: da el rol de admin a otra cuenta antes de borrar la tuya',
    };
  }

  if (user.role === 'coach') await releaseCoachLinks(userId);

  const routines = await Routine.find({ userId }).select('days').lean();
  const dayIds = routines.flatMap((routine) => routine.days.map(String));
  const days = await Day.find({ _id: { $in: dayIds } })
    .select('exercises')
    .lean();
  const exerciseIds = days.flatMap((day) => day.exercises.map(String));

  await Exercise.deleteMany({ _id: { $in: exerciseIds } });
  await Day.deleteMany({ _id: { $in: dayIds } });
  await Routine.deleteMany({ userId });
  await Progress.deleteMany({ userId });
  await AiUsage.deleteMany({ userId });
  await AppFeedback.deleteMany({ userId });
  await ChallengeEnrollment.deleteMany({ userId });
  await ChatBotUsage.deleteMany({ userId });
  await HandsFreeUser.deleteMany({ userId });
  await StarterGraduation.deleteMany({ userId });
  await CoachRequest.deleteMany({ $or: [{ userId }, { coachId: userId }] });
  await AdminCoachRequest.deleteMany({ userId });
  // La cuenta va al final: si algo falla antes, se puede reintentar con la misma sesión.
  await User.deleteOne({ _id: userId });

  return { ok: true, data: { deleted: true } };
}
