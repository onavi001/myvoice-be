// Solicitudes de coach: listar y buscar coaches, pedir uno, y aceptar o rechazar desde el lado del coach.
import CoachRequest from '../models/CoachRequest';
import User from '../models/Users';
import {
  assertCoachCanAcceptClient,
  coachClientLimitStatus,
  ensureCoachCode,
  normalizeCoachCode,
} from './coachHelpers';
import { serializeCoachPublic, serializeClientForCoach } from './coachSerializers';
import type { ServiceResult } from './serviceResult';
import { isDuplicateKeyError } from '../models/pendingRequestIndexes';

export async function listCoachesService(): Promise<ServiceResult<unknown[]>> {
  const coaches = await User.find({ role: 'coach' }).select('username bio specialties').lean();
  const serializedCoaches = coaches.map((c) => serializeCoachPublic(c));
  return { ok: true, data: serializedCoaches };
}

export async function requestCoachService(userId: string, coachId: string): Promise<ServiceResult<{ id: unknown }>> {
  const user = await User.findById(userId).lean();
  if (!user) return { ok: false, status: 404, message: 'Usuario no encontrado' };
  if (user.role !== 'user') return { ok: false, status: 403, message: 'Solo los usuarios pueden solicitar coaches' };
  if (user.coachId) return { ok: false, status: 400, message: 'Ya tienes un coach asignado' };

  const coach = await User.findById(coachId);
  if (!coach || coach.role !== 'coach') return { ok: false, status: 404, message: 'Coach no encontrado' };

  const existingRequest = await CoachRequest.findOne({ userId, status: 'pending' });
  if (existingRequest) return { ok: false, status: 400, message: 'Ya tienes una solicitud pendiente' };

  const coachRequest = new CoachRequest({ userId, coachId, status: 'pending' });
  try {
    await coachRequest.save();
  } catch (error) {
    // Otra petición simultánea la creó antes (ver models/pendingRequestIndexes).
    if (isDuplicateKeyError(error)) return { ok: false, status: 400, message: 'Ya tienes una solicitud pendiente' };
    throw error;
  }
  return { ok: true, data: { id: coachRequest._id } };
}

export async function requestCoachByCodeService(
  userId: string,
  rawCode: string
): Promise<ServiceResult<{ id: unknown }>> {
  const code = normalizeCoachCode(rawCode);
  if (!code) return { ok: false, status: 400, message: 'Código inválido' };

  const coach = await User.findOne({ coachCode: code, role: 'coach' }).lean();
  if (!coach) return { ok: false, status: 404, message: 'Coach no encontrado con ese código' };

  return requestCoachService(userId, coach._id.toString());
}

export async function getCoachByCodeService(rawCode: string): Promise<ServiceResult<unknown>> {
  const code = normalizeCoachCode(rawCode);
  if (!code) return { ok: false, status: 400, message: 'Código inválido' };

  const coach = await User.findOne({ coachCode: code, role: 'coach' })
    .select('username bio specialties coachCode')
    .lean();
  if (!coach) return { ok: false, status: 404, message: 'Coach no encontrado' };

  const limitStatus = await coachClientLimitStatus(coach._id.toString());
  return {
    ok: true,
    data: {
      ...serializeCoachPublic(coach),
      coachCode: coach.coachCode,
      acceptingClients: !limitStatus.atLimit,
      clientCount: limitStatus.clientCount,
      clientLimit: limitStatus.clientLimit,
    },
  };
}

export async function getCoachProfileService(coachId: string): Promise<ServiceResult<unknown>> {
  const coach = await User.findById(coachId).lean();
  if (!coach) return { ok: false, status: 404, message: 'Usuario no encontrado' };
  if (coach.role !== 'coach') return { ok: false, status: 403, message: 'Solo coaches pueden ver este perfil' };

  const coachCode = await ensureCoachCode(coachId);
  const limitStatus = await coachClientLimitStatus(coachId);

  return {
    ok: true,
    data: {
      coachCode,
      clientCount: limitStatus.clientCount,
      clientLimit: limitStatus.clientLimit,
      atLimit: limitStatus.atLimit,
    },
  };
}

export async function getCoachRequestsService(userId: string): Promise<ServiceResult<unknown[]>> {
  const user = await User.findById(userId).lean();
  if (!user) return { ok: false, status: 404, message: 'Usuario no encontrado' };
  if (user.role !== 'coach') return { ok: false, status: 403, message: 'Solo los coaches pueden ver solicitudes' };

  const requests = await CoachRequest.find({ coachId: userId, status: 'pending' })
    .populate('userId', 'username bio goals notes trainingProfile')
    .lean();
  return { ok: true, data: requests };
}

export async function acceptCoachRequestService(coachId: string, clientId: string): Promise<ServiceResult<unknown>> {
  const coach = await User.findById(coachId).lean();
  if (!coach) return { ok: false, status: 404, message: 'Usuario no encontrado' };
  // Quien dejó de ser coach conserva las solicitudes que le enviaron, pero ya no puede responderlas.
  if (coach.role !== 'coach')
    return { ok: false, status: 403, message: 'Solo los coaches pueden responder solicitudes' };

  const limitCheck = await assertCoachCanAcceptClient(coachId);
  if (!limitCheck.ok) return { ok: false, status: limitCheck.status, message: limitCheck.message };

  const request = await CoachRequest.findOne({ userId: clientId, coachId: coach._id, status: 'pending' });
  if (!request) return { ok: false, status: 404, message: 'Solicitud no encontrada' };

  // El cliente es quien envió la solicitud, nunca el valor recibido.
  const user = await User.findById(request.userId);
  if (!user) return { ok: false, status: 404, message: 'Usuario no encontrado' };
  // Pudo pedir coach siendo atleta y después pasar a coach o admin.
  if (user.role !== 'user') return { ok: false, status: 400, message: 'Ese usuario ya no es atleta' };

  request.status = 'accepted';
  await request.save();
  user.coachId = coach._id;
  await user.save();

  await CoachRequest.updateMany(
    { userId: request.userId, status: 'pending', _id: { $ne: request._id } },
    { $set: { status: 'rejected' } }
  );
  return { ok: true, data: serializeClientForCoach(user) };
}

export async function rejectCoachRequestService(coachId: string, clientId: string): Promise<ServiceResult<unknown>> {
  const coach = await User.findById(coachId).lean();
  if (!coach) return { ok: false, status: 404, message: 'Usuario no encontrado' };
  // Quien dejó de ser coach conserva las solicitudes que le enviaron, pero ya no puede responderlas.
  if (coach.role !== 'coach')
    return { ok: false, status: 403, message: 'Solo los coaches pueden responder solicitudes' };

  const request = await CoachRequest.findOne({ userId: clientId, coachId: coach._id, status: 'pending' });
  if (!request) return { ok: false, status: 404, message: 'Solicitud no encontrada' };

  request.status = 'rejected';
  await request.save();
  return { ok: true, data: request };
}
