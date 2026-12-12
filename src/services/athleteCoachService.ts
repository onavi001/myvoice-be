// Lado del atleta: estado de su coach, asignaciones vistas y dejar al coach.
import CoachRequest from '../models/CoachRequest';
import Routine from '../models/Routine';
import User from '../models/Users';
import { serializeCoachPublic } from './coachSerializers';
import type { ServiceResult } from './serviceResult';
import { unlinkCoachFromClient } from './coachClientService';

export async function getMyCoachOverviewService(userId: string): Promise<ServiceResult<unknown>> {
  const user = await User.findById(userId).lean();
  if (!user) return { ok: false, status: 404, message: 'Usuario no encontrado' };
  if (user.role !== 'user') {
    return { ok: true, data: { status: 'not_applicable' } };
  }

  if (user.coachId) {
    const coach = await User.findById(user.coachId).select('username bio specialties').lean();
    if (!coach) {
      return { ok: true, data: { status: 'none' } };
    }
    const assignedRoutineCount = await Routine.countDocuments({
      userId,
      couchId: user.coachId,
    });
    const pendingAssignments = await Routine.find({
      userId,
      couchId: user.coachId,
      $or: [{ assignmentSeenAt: { $exists: false } }, { assignmentSeenAt: null }],
    })
      .select('name coachMessage createdAt')
      .sort({ createdAt: -1 })
      .lean();

    return {
      ok: true,
      data: {
        status: 'assigned',
        coach: serializeCoachPublic(coach),
        assignedRoutineCount,
        pendingAssignments: pendingAssignments.map((routine) => ({
          routineId: routine._id.toString(),
          routineName: routine.name,
          coachMessage: routine.coachMessage ?? '',
          assignedAt: routine.createdAt.toISOString(),
        })),
      },
    };
  }

  const pending = await CoachRequest.findOne({ userId, status: 'pending' })
    .populate('coachId', 'username bio specialties')
    .lean();

  if (pending) {
    const coachRef = pending.coachId as {
      _id?: { toString(): string };
      username?: string;
      bio?: string;
      specialties?: string[];
    } | null;
    return {
      ok: true,
      data: {
        status: 'pending',
        pendingRequest: {
          _id: pending._id.toString(),
          createdAt: pending.createdAt,
          coach: coachRef ? serializeCoachPublic(coachRef) : null,
        },
      },
    };
  }

  return { ok: true, data: { status: 'none' } };
}

export async function markAssignmentSeenService(userId: string, routineId: string): Promise<ServiceResult<unknown>> {
  const routine = await Routine.findOne({ _id: routineId, userId, couchId: { $exists: true, $ne: null } });
  if (!routine) return { ok: false, status: 404, message: 'Rutina no encontrada' };

  routine.assignmentSeenAt = new Date();
  await routine.save();

  return {
    ok: true,
    data: {
      routineId: routine._id.toString(),
      assignmentSeenAt: routine.assignmentSeenAt.toISOString(),
    },
  };
}

export async function leaveCoachService(
  userId: string
): Promise<ServiceResult<{ action: 'left' | 'cancelled_pending'; clientId?: string; coachId?: string }>> {
  const user = await User.findById(userId);
  if (!user) return { ok: false, status: 404, message: 'Usuario no encontrado' };
  if (user.role !== 'user') return { ok: false, status: 403, message: 'Solo los usuarios pueden dejar a un coach' };

  if (user.coachId) {
    const coachId = user.coachId.toString();
    const result = await unlinkCoachFromClient(userId, coachId);
    if (!result.ok) return result;
    return { ok: true, data: { action: 'left', clientId: userId, coachId: result.data.coachId } };
  }

  const pending = await CoachRequest.findOne({ userId, status: 'pending' });
  if (pending) {
    pending.status = 'rejected';
    await pending.save();
    return { ok: true, data: { action: 'cancelled_pending' } };
  }

  return { ok: false, status: 400, message: 'No tienes coach ni solicitudes pendientes' };
}
