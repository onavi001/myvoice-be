import mongoose, { Types } from 'mongoose';
import HandsFreeStat, { HANDS_FREE_COMMANDS, type HandsFreeCommandName } from '../models/HandsFreeStat';
import HandsFreeUser from '../models/HandsFreeUser';
import type { HandsFreeEvent } from '../validators/handsFreeValidators';

const DAY_MS = 24 * 60 * 60 * 1000;
export const HANDS_FREE_DEFAULT_DAYS = 30;
export const HANDS_FREE_MAX_DAYS = 180;

const startOfUtcDay = (date: Date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));

export type HandsFreeDay = {
  /** YYYY-MM-DD (UTC). */
  date: string;
  tipShown: number;
  sessions: number;
  fromTip: number;
  commands: Record<HandsFreeCommandName, number>;
  unrecognized: number;
  permissionDenied: number;
  unavailable: number;
};

export type HandsFreeReport = {
  /** Solo días con uso, del más reciente al más viejo. */
  days: HandsFreeDay[];
  users: {
    /** Personas que lo activaron alguna vez. */
    total: number;
    /** De ellas, las que lo activaron en 2 sesiones o más. */
    returning: number;
    /** Personas que lo activaron en los últimos 7 días. */
    activeLast7Days: number;
  };
};

/** Suma un evento a los conteos del día. */
export async function recordHandsFreeEvent(userId: string, event: HandsFreeEvent, now = new Date()): Promise<void> {
  if (mongoose.connection.readyState !== 1) return;
  const inc: Record<string, number> = {};
  if (event.type === 'tipShown') inc.tipShown = 1;
  if (event.type === 'start') {
    inc.sessions = 1;
    if (event.source === 'tip') inc.fromTip = 1;
  }
  if (event.type === 'end') {
    for (const name of HANDS_FREE_COMMANDS) {
      const value = event.commands[name] ?? 0;
      if (value > 0) inc[`commands.${name}`] = value;
    }
    if (event.unrecognized > 0) inc.unrecognized = event.unrecognized;
    if (event.error === 'permission') inc.permissionDenied = 1;
    if (event.error === 'unavailable') inc.unavailable = 1;
  }

  if (Object.keys(inc).length > 0) {
    await HandsFreeStat.updateOne({ day: startOfUtcDay(now) }, { $inc: inc }, { upsert: true });
  }
  if (event.type === 'start') {
    await HandsFreeUser.updateOne(
      { userId: new Types.ObjectId(userId) },
      { $inc: { sessions: 1 }, $set: { lastUsedAt: now }, $setOnInsert: { firstUsedAt: now } },
      { upsert: true }
    );
  }
}

export async function getHandsFreeReport(days: number, now = new Date()): Promise<HandsFreeReport> {
  const since = new Date(startOfUtcDay(now).getTime() - (days - 1) * DAY_MS);
  const [rows, total, returning, activeLast7Days] = await Promise.all([
    HandsFreeStat.find({ day: { $gte: since } })
      .sort({ day: -1 })
      .lean(),
    HandsFreeUser.countDocuments({}),
    HandsFreeUser.countDocuments({ sessions: { $gte: 2 } }),
    HandsFreeUser.countDocuments({ lastUsedAt: { $gte: new Date(now.getTime() - 7 * DAY_MS) } }),
  ]);
  return {
    days: rows.map((row) => ({
      date: row.day.toISOString().slice(0, 10),
      tipShown: row.tipShown ?? 0,
      sessions: row.sessions ?? 0,
      fromTip: row.fromTip ?? 0,
      commands: Object.fromEntries(HANDS_FREE_COMMANDS.map((name) => [name, row.commands?.[name] ?? 0])) as Record<
        HandsFreeCommandName,
        number
      >,
      unrecognized: row.unrecognized ?? 0,
      permissionDenied: row.permissionDenied ?? 0,
      unavailable: row.unavailable ?? 0,
    })),
    users: { total, returning, activeLast7Days },
  };
}
