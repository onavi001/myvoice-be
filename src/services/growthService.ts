import { Types } from 'mongoose';
import ChallengeEnrollment, { CHALLENGE_DAYS, CHALLENGE_GOAL } from '../models/ChallengeEnrollment';
import Progress from '../models/Progress';
import Routine from '../models/Routine';
import StarterGraduation from '../models/StarterGraduation';
import User from '../models/Users';

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

export const GROWTH_MAX_WEEKS = 26;

export type FunnelCounts = {
  /** Cuentas de rol user creadas en la semana (o en la ventana, en los totales). */
  registered: number;
  /** Tienen al menos una rutina (propia o asignada). */
  createdRoutine: number;
  /** Registraron al menos un ejercicio hecho (cada ejercicio marcado crea un Progress). */
  trained: number;
  /** Llevan 14 días o más registrados: los únicos que pueden haber vuelto la 2.ª semana. */
  week2Eligible: number;
  /** De los anteriores, entrenaron entre el día 7 y el 14 desde el registro. */
  returnedWeek2: number;
};

export type GrowthCohort = FunnelCounts & { weekStart: string };

/**
 * Embudo del plan de inicio (principiantes, sin IA), por plan creado en la ventana. Un entreno es un día del plan
 * con al menos un ejercicio marcado como hecho en una fecha (UTC).
 */
export type StarterFunnel = {
  plans: number;
  firstWorkout: number;
  threeWorkouts: number;
  /** Planes con 14 días o más: los únicos que pueden haber vuelto la 2.ª semana. */
  week2Eligible: number;
  /** De los anteriores, entrenaron entre el día 7 y el 14 desde que se creó el plan. */
  returnedWeek2: number;
  /** Aceptaron subir al menos a la etapa 2. */
  leveledUp: number;
  /** Se graduaron: eligieron el plan intermedio o personalizarlo con IA. */
  graduated: number;
};

/**
 * Embudo del reto de 30 días, por persona apuntada (o que lo reinició) en la ventana. Un día entrenado es una fecha
 * (UTC) con algún ejercicio hecho, de cualquier rutina, dentro de los 30 días desde que se apuntó.
 */
export type ChallengeFunnel = {
  joined: number;
  /** Entrenaron al menos un día. */
  trained: number;
  /** Llegaron a la mitad de la meta. */
  halfway: number;
  /** Llegaron a la meta dentro de los 30 días. */
  completed: number;
  /** Ya pasaron sus 30 días: el denominador justo para `completed`. */
  ended: number;
};

export type GrowthFunnel = {
  weeks: number;
  cohorts: GrowthCohort[];
  totals: FunnelCounts;
  /** Personas distintas que entrenaron en los últimos 7 días, sin importar cuándo se registraron. */
  activeLast7Days: number;
  starter: StarterFunnel;
  challenge: ChallengeFunnel;
};

const emptyCounts = (): FunnelCounts => ({
  registered: 0,
  createdRoutine: 0,
  trained: 0,
  week2Eligible: 0,
  returnedWeek2: 0,
});

/** Lunes 00:00 UTC de la semana de `date`. */
function weekStartUtc(date: Date): Date {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const sinceMonday = (d.getUTCDay() + 6) % 7;
  return new Date(d.getTime() - sinceMonday * DAY_MS);
}

/**
 * Embudo de usuarios nuevos por semana de registro. Solo cuenta conteos: no devuelve datos de nadie.
 * Coaches y admins quedan fuera porque no llegan por la misma vía que un usuario nuevo.
 */
export async function getGrowthFunnel(weeks: number, now = new Date()): Promise<GrowthFunnel> {
  const firstWeek = new Date(weekStartUtc(now).getTime() - (weeks - 1) * WEEK_MS);

  const users = await User.find({ role: 'user', createdAt: { $gte: firstWeek } }, { _id: 1, createdAt: 1 }).lean<
    { _id: Types.ObjectId; createdAt: Date }[]
  >();
  const ids = users.map((u) => u._id);

  const [routineOwners, trainingDays, activeIds] = await Promise.all([
    ids.length ? Routine.distinct('userId', { userId: { $in: ids } }) : Promise.resolve([]),
    ids.length
      ? Progress.aggregate<{ _id: Types.ObjectId; dates: Date[] }>([
          { $match: { userId: { $in: ids } } },
          { $group: { _id: '$userId', dates: { $push: '$date' } } },
        ])
      : Promise.resolve([]),
    Progress.distinct('userId', { date: { $gte: new Date(now.getTime() - WEEK_MS) } }),
  ]);

  const withRoutine = new Set(routineOwners.map(String));
  const datesByUser = new Map(trainingDays.map((row) => [String(row._id), row.dates]));

  const cohorts: GrowthCohort[] = Array.from({ length: weeks }, (_, i) => ({
    weekStart: new Date(firstWeek.getTime() + i * WEEK_MS).toISOString().slice(0, 10),
    ...emptyCounts(),
  }));
  const totals = emptyCounts();

  for (const user of users) {
    const index = Math.floor((weekStartUtc(user.createdAt).getTime() - firstWeek.getTime()) / WEEK_MS);
    const cohort = cohorts[index];
    if (!cohort) continue;
    const created = user.createdAt.getTime();
    const dates = datesByUser.get(String(user._id)) ?? [];
    const eligible = now.getTime() - created >= 2 * WEEK_MS;
    const returned =
      eligible &&
      dates.some((d) => {
        const offset = new Date(d).getTime() - created;
        return offset >= WEEK_MS && offset < 2 * WEEK_MS;
      });

    for (const counts of [cohort, totals]) {
      counts.registered += 1;
      if (withRoutine.has(String(user._id))) counts.createdRoutine += 1;
      if (dates.length > 0) counts.trained += 1;
      if (eligible) counts.week2Eligible += 1;
      if (returned) counts.returnedWeek2 += 1;
    }
  }

  return {
    weeks,
    cohorts,
    totals,
    activeLast7Days: activeIds.length,
    starter: await getStarterFunnel(firstWeek, now),
    challenge: await getChallengeFunnel(firstWeek, now),
  };
}

async function getStarterFunnel(since: Date, now: Date): Promise<StarterFunnel> {
  const plans = await Routine.find(
    { starterPlan: true, createdAt: { $gte: since } },
    { _id: 1, userId: 1, createdAt: 1, starterStage: 1 }
  ).lean<{ _id: Types.ObjectId; userId: Types.ObjectId; createdAt: Date; starterStage?: number }[]>();
  const funnel: StarterFunnel = {
    plans: plans.length,
    firstWorkout: 0,
    threeWorkouts: 0,
    week2Eligible: 0,
    returnedWeek2: 0,
    leveledUp: 0,
    graduated: 0,
  };
  if (plans.length === 0) return funnel;
  funnel.graduated = await StarterGraduation.countDocuments({ starterRoutineId: { $in: plans.map((p) => p._id) } });

  // userId va en el filtro para usar el índice { userId, date } de Progress.
  const sessions = await Progress.aggregate<{ _id: { routineId: Types.ObjectId }; dates: Date[] }>([
    {
      $match: {
        userId: { $in: [...new Set(plans.map((p) => String(p.userId)))].map((id) => new Types.ObjectId(id)) },
        routineId: { $in: plans.map((p) => p._id) },
        completed: true,
      },
    },
    {
      $group: {
        _id: {
          routineId: '$routineId',
          dayId: '$dayId',
          day: { $dateToString: { format: '%Y-%m-%d', date: '$date' } },
        },
        at: { $min: '$date' },
      },
    },
    { $group: { _id: { routineId: '$_id.routineId' }, dates: { $push: '$at' } } },
  ]);
  const sessionsByPlan = new Map(sessions.map((row) => [String(row._id.routineId), row.dates]));

  for (const plan of plans) {
    const dates = sessionsByPlan.get(String(plan._id)) ?? [];
    const created = plan.createdAt.getTime();
    const eligible = now.getTime() - created >= 2 * WEEK_MS;
    if (dates.length >= 1) funnel.firstWorkout += 1;
    if (dates.length >= 3) funnel.threeWorkouts += 1;
    if (eligible) funnel.week2Eligible += 1;
    if (
      eligible &&
      dates.some((d) => {
        const offset = new Date(d).getTime() - created;
        return offset >= WEEK_MS && offset < 2 * WEEK_MS;
      })
    ) {
      funnel.returnedWeek2 += 1;
    }
    if ((plan.starterStage ?? 1) >= 2) funnel.leveledUp += 1;
  }
  return funnel;
}

async function getChallengeFunnel(since: Date, now: Date): Promise<ChallengeFunnel> {
  const enrollments = await ChallengeEnrollment.find({ startedAt: { $gte: since } }, { userId: 1, startedAt: 1 }).lean<
    { userId: Types.ObjectId; startedAt: Date }[]
  >();
  const funnel: ChallengeFunnel = { joined: enrollments.length, trained: 0, halfway: 0, completed: 0, ended: 0 };
  if (enrollments.length === 0) return funnel;

  const windowMs = CHALLENGE_DAYS * DAY_MS;
  const earliest = new Date(Math.min(...enrollments.map((e) => e.startedAt.getTime())));
  // Un documento por usuario y fecha UTC con algún ejercicio hecho desde el primer inicio.
  const rows = await Progress.aggregate<{ _id: { userId: Types.ObjectId; day: string }; first: Date; last: Date }>([
    { $match: { userId: { $in: enrollments.map((e) => e.userId) }, completed: true, date: { $gte: earliest } } },
    {
      $group: {
        _id: { userId: '$userId', day: { $dateToString: { format: '%Y-%m-%d', date: '$date' } } },
        first: { $min: '$date' },
        last: { $max: '$date' },
      },
    },
  ]);
  const daysByUser = new Map<string, { first: number; last: number }[]>();
  for (const row of rows) {
    const key = String(row._id.userId);
    daysByUser.set(key, [...(daysByUser.get(key) ?? []), { first: row.first.getTime(), last: row.last.getTime() }]);
  }

  const half = Math.ceil(CHALLENGE_GOAL / 2);
  for (const { userId, startedAt } of enrollments) {
    const start = startedAt.getTime();
    // El día cuenta si entrenó en algún momento dentro de la ventana (antes y después de apuntarse, el mismo día).
    const days = (daysByUser.get(String(userId)) ?? []).filter(
      ({ first, last }) => last >= start && first < start + windowMs
    ).length;
    if (days >= 1) funnel.trained += 1;
    if (days >= half) funnel.halfway += 1;
    if (days >= CHALLENGE_GOAL) funnel.completed += 1;
    if (now.getTime() - start >= windowMs) funnel.ended += 1;
  }
  return funnel;
}
