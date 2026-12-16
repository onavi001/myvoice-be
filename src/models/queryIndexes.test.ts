import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import Day from './Day';
import Progress from './Progress';
import Routine from './Routine';
import User from './Users';

let mongo: MongoMemoryServer;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  // Mongoose crea los índices del esquema al arrancar (autoIndex); aquí se espera a que terminen.
  await Promise.all([Day.init(), Progress.init(), Routine.init(), User.init()]);
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

/** Etapas del plan elegido: COLLSCAN si recorre la colección entera, IXSCAN o EXPRESS_IXSCAN si usa un índice. */
function planStages(plan: unknown): string[] {
  const node = plan as { stage?: string; inputStage?: unknown; inputStages?: unknown[] };
  return [
    ...(node.stage ? [node.stage] : []),
    ...(node.inputStage ? planStages(node.inputStage) : []),
    ...(node.inputStages ?? []).flatMap(planStages),
  ];
}

async function winningStages(query: mongoose.Query<unknown, unknown>) {
  const explained = (await query.explain('queryPlanner')) as { queryPlanner: { winningPlan: unknown } };
  return planStages(explained.queryPlanner.winningPlan);
}

const id = () => new mongoose.Types.ObjectId();

// Las consultas de cada petición frecuente no deben recorrer la colección entera.
describe('índices de las consultas frecuentes', () => {
  it.each([
    ['progreso de un usuario', () => Progress.find({ userId: id() }).sort({ date: -1 })],
    [
      'actividad de los clientes del coach',
      () => Progress.find({ userId: { $in: [id(), id()] }, completed: true, date: { $gte: new Date() } }),
    ],
    ['rutinas de un usuario', () => Routine.find({ userId: id() })],
    ['rutinas asignadas por un coach', () => Routine.find({ couchId: id() })],
    ['rutina que contiene un día', () => Routine.findOne({ days: id() })],
    ['día que contiene un ejercicio', () => Day.findOne({ exercises: id() })],
    ['clientes de un coach', () => User.find({ coachId: id() })],
  ])('%s usa un índice', async (_name, build) => {
    const stages = await winningStages(build() as mongoose.Query<unknown, unknown>);
    expect(stages.some((stage) => stage.endsWith('IXSCAN'))).toBe(true);
    expect(stages).not.toContain('COLLSCAN');
  });
});
