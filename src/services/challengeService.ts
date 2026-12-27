import { Types } from 'mongoose';
import ChallengeEnrollment, { CHALLENGE_DAYS, CHALLENGE_GOAL } from '../models/ChallengeEnrollment';

export type ChallengeView = { startedAt: string; days: number; goal: number };

const toView = (startedAt: Date): ChallengeView => ({
  startedAt: startedAt.toISOString(),
  days: CHALLENGE_DAYS,
  goal: CHALLENGE_GOAL,
});

export async function getChallenge(userId: string): Promise<ChallengeView | null> {
  const enrollment = await ChallengeEnrollment.findOne({ userId: new Types.ObjectId(userId) }).lean();
  return enrollment ? toView(enrollment.startedAt) : null;
}

/** Apuntarse o volver a empezar: la fecha de inicio pasa a ser ahora. */
export async function startChallenge(userId: string, now = new Date()): Promise<ChallengeView> {
  await ChallengeEnrollment.updateOne(
    { userId: new Types.ObjectId(userId) },
    { $set: { startedAt: now } },
    { upsert: true }
  );
  return toView(now);
}

export async function leaveChallenge(userId: string): Promise<void> {
  await ChallengeEnrollment.deleteOne({ userId: new Types.ObjectId(userId) });
}
