import { Request, Response } from 'express';
import { sendError, sendSuccess } from '../utils/apiResponse';
import { generateRoutineSchema } from '../validators/routineValidators';
import { limitIssueMessage } from '../validators/limits';
import { generateRoutineDraft } from '../services/routineAiService';
import { reserveTrial } from '../services/trialService';
import { buildStarterRoutine, shouldUseStarterPlan } from '../services/starterPlans';

const TRIAL_MESSAGES = {
  ip: 'Ya probaste varias veces hoy. Crea tu cuenta gratis para generar más rutinas.',
  global: 'Ahora mismo hay mucha demanda. Crea tu cuenta gratis para generar tu rutina.',
} as const;

// POST /api/trial/routine - Generar una rutina sin cuenta (no se guarda)
export const generateTrialRoutine = async (req: Request, res: Response) => {
  const parsed = generateRoutineSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return sendError(
      res,
      400,
      limitIssueMessage(parsed.error.issues) ?? 'Datos de rutina inválidos',
      parsed.error.issues
    );
  }

  const input = parsed.data;
  if (shouldUseStarterPlan({ level: input.level ?? 'principiante', notes: input.notes ?? '' })) {
    // Sin IA: no gasta las pruebas del día (solo protegen el coste de la IA).
    const routine = buildStarterRoutine({
      name: input.name ?? 'Mi rutina',
      goal: input.goal ?? 'hipertrofia',
      days: Number(input.days) || 3,
      equipment: input.equipment ?? 'gym',
      focus: input.focus ?? 'equilibrado',
      sessionDurationMin: Number(input.sessionDurationMin) || 45,
      heightCm: Number(input.heightCm) || 170,
      weightKg: Number(input.weightKg) || 70,
    });
    return sendSuccess(res, 200, 'Rutina generada correctamente', { ...routine, starterPlan: true });
  }

  let release: (() => Promise<void>) | null = null;
  try {
    const reservation = await reserveTrial(req.ip ?? 'unknown');
    if (!reservation.ok) {
      return sendError(
        res,
        429,
        TRIAL_MESSAGES[reservation.reason],
        reservation.reason === 'ip' ? 'TRIAL_LIMIT_EXCEEDED' : 'TRIAL_UNAVAILABLE'
      );
    }
    release = reservation.release;

    const {
      name = 'Mi rutina',
      goal = 'hipertrofia',
      level = 'principiante',
      days = 3,
      equipment = 'gym',
      notes = '',
      biologicalSex = 'masculino',
      heightCm = 170,
      weightKg = 70,
      sessionDurationMin = 60,
    } = parsed.data;

    const draft = await generateRoutineDraft({
      userId: 'trial',
      name,
      goal,
      level,
      days: Number(days) || 3,
      equipment,
      notes,
      biologicalSex,
      heightCm: Number(heightCm) || 170,
      weightKg: Number(weightKg) || 70,
      sessionDurationMin: Number(sessionDurationMin) || 60,
    });
    // Sin cuenta no hay dueño: la app la guarda con su cuenta después de registrarse.
    const { userId: _owner, ...routine } = draft;
    return sendSuccess(res, 200, 'Rutina generada correctamente', routine);
  } catch (error) {
    if (release) await release().catch(() => undefined);
    return sendError(res, 500, 'Error al generar rutina');
  }
};
