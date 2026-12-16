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

describe('updateRoutineWithRelations: lo que se quita', () => {
  it('borra los días y ejercicios que ya no están en la rutina', async () => {
    const routineId = await createRoutineWithRelations({
      userId: userA,
      name: 'Rutina',
      days: [
        { dayName: 'Pierna', exercises: [{ name: 'Sentadilla' }, { name: 'Zancada' }] },
        { dayName: 'Brazo', exercises: [{ name: 'Curl' }] },
      ],
    });
    const routine = await Routine.findById(routineId).lean();
    const [legDay, armDay] = await Promise.all(routine!.days.map((id) => Day.findById(id).lean()));
    const [squatId, lungeId] = legDay!.exercises.map(String);
    const curlId = String(armDay!.exercises[0]);
    const other = await createRoutine(userA, 'Otra', 'Remo');

    await updateRoutineWithRelations({
      routineId,
      days: [{ _id: String(legDay!._id), dayName: 'Pierna', exercises: [{ _id: squatId, name: 'Sentadilla' }] }],
    });

    expect(await Day.exists({ _id: armDay!._id })).toBeNull();
    expect(await Exercise.exists({ _id: curlId })).toBeNull();
    expect(await Exercise.exists({ _id: lungeId })).toBeNull();
    expect(await Exercise.exists({ _id: squatId })).not.toBeNull();
    // Lo de otras rutinas no se toca.
    expect(await Day.exists({ _id: other.dayId })).not.toBeNull();
    expect(await Exercise.exists({ _id: other.exerciseId })).not.toBeNull();
  });

  it('un ejercicio movido a otro día de la misma rutina se conserva', async () => {
    const routineId = await createRoutineWithRelations({
      userId: userA,
      name: 'Rutina',
      days: [
        { dayName: 'A', exercises: [{ name: 'Sentadilla' }] },
        { dayName: 'B', exercises: [] },
      ],
    });
    const routine = await Routine.findById(routineId).lean();
    const [dayA, dayB] = await Promise.all(routine!.days.map((id) => Day.findById(id).lean()));
    const squatId = String(dayA!.exercises[0]);

    await updateRoutineWithRelations({
      routineId,
      days: [
        { _id: String(dayA!._id), dayName: 'A', exercises: [] },
        { _id: String(dayB!._id), dayName: 'B', exercises: [{ _id: squatId, name: 'Sentadilla' }] },
      ],
    });

    expect((await Day.findById(dayB!._id).lean())!.exercises.map(String)).toEqual([squatId]);
    expect(await Exercise.exists({ _id: squatId })).not.toBeNull();
  });

  it('un _id repetido se guarda como copia y no deja el mismo documento dos veces', async () => {
    const own = await createRoutine(userA, 'Pierna', 'Sentadilla');

    await updateRoutineWithRelations({
      routineId: own.routineId,
      days: [
        { _id: own.dayId, dayName: 'Pierna', exercises: [{ _id: own.exerciseId, name: 'Sentadilla' }] },
        { _id: own.dayId, dayName: 'Pierna 2', exercises: [{ _id: own.exerciseId, name: 'Sentadilla 2' }] },
      ],
    });

    const routine = await Routine.findById(own.routineId).lean();
    const dayIds = routine!.days.map(String);
    expect(new Set(dayIds).size).toBe(2);
    const days = await Promise.all(dayIds.map((id) => Day.findById(id).lean()));
    expect(days.map((d) => d!.dayName)).toEqual(['Pierna', 'Pierna 2']);
    const exerciseIds = days.flatMap((d) => d!.exercises.map(String));
    expect(new Set(exerciseIds).size).toBe(2);
    expect((await Exercise.findById(own.exerciseId).lean())!.name).toBe('Sentadilla');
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
