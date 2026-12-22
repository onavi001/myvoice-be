import { Types } from 'mongoose';
import Progress from '../models/Progress';
import Routine from '../models/Routine';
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

export type GrowthFunnel = {
  weeks: number;
  cohorts: GrowthCohort[];
  totals: FunnelCounts;
  /** Personas distintas que entrenaron en los últimos 7 días, sin importar cuándo se registraron. */
  activeLast7Days: number;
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

  return { weeks, cohorts, totals, activeLast7Days: activeIds.length };
}
