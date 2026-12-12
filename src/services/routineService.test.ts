import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import Day from '../models/Day';
import Exercise from '../models/Exercise';
import Routine from '../models/Routine';
import Video from '../models/Video';
import { createRoutineWithRelations, updateRoutineWithRelations } from './routineService';

let mongo: MongoMemoryServer;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await Promise.all([Routine.deleteMany({}), Day.deleteMany({}), Exercise.deleteMany({}), Video.deleteMany({})]);
});

const userA = new mongoose.Types.ObjectId().toString();
const userB = new mongoose.Types.ObjectId().toString();

async function createRoutine(userId: string, dayName: string, exerciseName: string) {
  const routineId = await createRoutineWithRelations({
    userId,
    name: `Rutina ${dayName}`,
    days: [{ dayName, exercises: [{ name: exerciseName, sets: 3, reps: 10 }] }],
  });
  const routine = await Routine.findById(routineId).lean();
  const day = await Day.findById(routine!.days[0]).lean();
  return { routineId, dayId: String(day!._id), exerciseId: String(day!.exercises[0]) };
}

describe('updateRoutineWithRelations', () => {
  it('actualiza en su lugar los días y ejercicios propios de la rutina', async () => {
    const own = await createRoutine(userA, 'Pierna', 'Sentadilla');
    await updateRoutineWithRelations({
      routineId: own.routineId,
      days: [
        { _id: own.dayId, dayName: 'Pierna pesada', exercises: [{ _id: own.exerciseId, name: 'Sentadilla', sets: 5 }] },
      ],
    });

    const routine = await Routine.findById(own.routineId).lean();
    expect(routine!.days.map(String)).toEqual([own.dayId]);
    expect((await Day.findById(own.dayId).lean())!.dayName).toBe('Pierna pesada');
    expect((await Exercise.findById(own.exerciseId).lean())!.sets).toBe(5);
  });

  it('no modifica días ni ejercicios de otra rutina aunque se envíen sus _id', async () => {
    const victim = await createRoutine(userA, 'Pierna', 'Sentadilla');
    const attacker = await createRoutine(userB, 'Brazo', 'Curl');

    await updateRoutineWithRelations({
      routineId: attacker.routineId,
      days: [
        {
          _id: victim.dayId,
          dayName: 'Robado',
          exercises: [{ _id: victim.exerciseId, name: 'Hackeado', sets: 99 }],
        },
      ],
    });

    const victimDay = await Day.findById(victim.dayId).lean();
    const victimExercise = await Exercise.findById(victim.exerciseId).lean();
    expect(victimDay!.dayName).toBe('Pierna');
    expect(victimDay!.exercises.map(String)).toEqual([victim.exerciseId]);
    expect(victimExercise).toMatchObject({ name: 'Sentadilla', sets: 3 });

    // La rutina del atacante recibe copias nuevas, no los documentos ajenos.
    const attackerRoutine = await Routine.findById(attacker.routineId).lean();
    expect(attackerRoutine!.days.map(String)).not.toContain(victim.dayId);
    const newDay = await Day.findById(attackerRoutine!.days[0]).lean();
    expect(newDay!.dayName).toBe('Robado');
    expect(newDay!.exercises.map(String)).not.toContain(victim.exerciseId);
  });
});

describe('createRoutineWithRelations', () => {
  it('guarda solo los ids de videos que llegan poblados', async () => {
    const video = await Video.create({ url: 'https://youtu.be/x', isCurrent: true });
    const routineId = await createRoutineWithRelations({
      userId: userA,
      name: 'Con video',
      days: [
        {
          dayName: 'Día',
          exercises: [{ name: 'Press', videos: [{ _id: video.id, url: video.url, isCurrent: true }] }],
        },
      ],
    });
    const routine = await Routine.findById(routineId).lean();
    const day = await Day.findById(routine!.days[0]).lean();
    const exercise = await Exercise.findById(day!.exercises[0]).lean();
    expect(exercise!.videos.map(String)).toEqual([video.id]);
  });
});
