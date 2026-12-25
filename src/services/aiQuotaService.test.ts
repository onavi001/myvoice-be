import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import AiUsage from '../models/AiUsage';
import User from '../models/Users';
import { currentUsageMonth, getAiUsageSummary, refundAiQuota, reserveAiQuota } from './aiQuotaService';

let mongo: MongoMemoryServer;
const userId = new mongoose.Types.ObjectId().toString();
const MONTH = '2026-06';

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await AiUsage.syncIndexes();
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await AiUsage.deleteMany({});
  await User.deleteMany({});
});

describe('reserveAiQuota', () => {
  it('permite hasta el límite y bloquea después', async () => {
    for (let i = 1; i <= 3; i += 1) {
      expect(await reserveAiQuota(userId, 'aiImport', MONTH)).toEqual({ ok: true, used: i });
    }
    expect(await reserveAiQuota(userId, 'aiImport', MONTH)).toEqual({ ok: false, used: 3 });
  });

  it('cuenta cada función por separado', async () => {
    for (let i = 0; i < 3; i += 1) await reserveAiQuota(userId, 'aiImport', MONTH);
    expect((await reserveAiQuota(userId, 'aiGenerate', MONTH)).ok).toBe(true);
  });

  it('cada mes empieza de cero', async () => {
    for (let i = 0; i < 3; i += 1) await reserveAiQuota(userId, 'aiImport', MONTH);
    expect((await reserveAiQuota(userId, 'aiImport', '2026-07')).ok).toBe(true);
  });

  it('no se pasa del límite con peticiones simultáneas', async () => {
    const results = await Promise.all(Array.from({ length: 10 }, () => reserveAiQuota(userId, 'aiGenerate', MONTH)));
    expect(results.filter((r) => r.ok)).toHaveLength(5);
    const doc = await AiUsage.findOne({ userId, month: MONTH }).lean();
    expect(doc?.counts.aiGenerate).toBe(5);
  });
});

describe('refundAiQuota', () => {
  it('devuelve una unidad y nunca baja de cero', async () => {
    await reserveAiQuota(userId, 'aiImport', MONTH);
    await refundAiQuota(userId, 'aiImport', MONTH);
    await refundAiQuota(userId, 'aiImport', MONTH);
    const doc = await AiUsage.findOne({ userId, month: MONTH }).lean();
    expect(doc?.counts.aiImport).toBe(0);
  });
});

describe('getAiUsageSummary', () => {
  it('reporta uso del mes actual, límites y si es ilimitado', async () => {
    const user = await User.create({ username: 'a', email: 'a@a.a', password: 'x', role: 'user' });
    await reserveAiQuota(user.id, 'aiGenerate', currentUsageMonth());
    const summary = await getAiUsageSummary(user.id);
    expect(summary.unlimited).toBe(false);
    expect(summary.counts).toEqual({ aiGenerate: 1, aiImport: 0, aiRegenerateExercise: 0, aiAdjustSession: 0 });
    expect(summary.limits.aiGenerate).toBe(5);

    const admin = await User.create({ username: 'b', email: 'b@b.b', password: 'x', role: 'admin' });
    expect((await getAiUsageSummary(admin.id)).unlimited).toBe(true);
  });
});

describe('getAiUsageSummary · hasCreatedAiRoutine', () => {
  it('es true si el usuario generó o importó una rutina con IA en cualquier mes', async () => {
    const generated = new mongoose.Types.ObjectId().toString();
    await reserveAiQuota(generated, 'aiGenerate', '2025-01');
    expect((await getAiUsageSummary(generated)).hasCreatedAiRoutine).toBe(true);

    const imported = new mongoose.Types.ObjectId().toString();
    await reserveAiQuota(imported, 'aiImport', '2025-03');
    expect((await getAiUsageSummary(imported)).hasCreatedAiRoutine).toBe(true);
  });

  it('es false sin rutinas con IA, aunque haya regenerado ejercicios o le devolvieran la unidad', async () => {
    const other = new mongoose.Types.ObjectId().toString();
    await reserveAiQuota(other, 'aiRegenerateExercise', '2025-01');
    await reserveAiQuota(other, 'aiGenerate', '2025-02');
    await refundAiQuota(other, 'aiGenerate', '2025-02');
    expect((await getAiUsageSummary(other)).hasCreatedAiRoutine).toBe(false);

    // El uso de otra cuenta no cuenta.
    await reserveAiQuota(new mongoose.Types.ObjectId().toString(), 'aiGenerate', '2025-01');
    expect((await getAiUsageSummary(other)).hasCreatedAiRoutine).toBe(false);
  });
});
