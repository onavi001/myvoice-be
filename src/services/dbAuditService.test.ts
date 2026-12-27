// Auditoría de la estructura de la base: colecciones con validador, índices esperados y datos con formato viejo.
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EXPECTED_INDEXES, REQUIRED_COLLECTIONS, runDbAudit } from './dbAuditService';

let mongo: MongoMemoryServer;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

const db = () => mongoose.connection.db!;

/** Base sana: colecciones con validador estricto y todos los índices esperados. */
async function healthyDb() {
  await db().dropDatabase();
  for (const name of REQUIRED_COLLECTIONS) {
    await db().createCollection(name, {
      validator: { $jsonSchema: { bsonType: 'object' } },
      validationAction: 'error',
    });
  }
  for (const [collection, names] of Object.entries(EXPECTED_INDEXES)) {
    for (const name of names) {
      if (name === '_id_') continue;
      // La clave da igual para la auditoría: solo mira los nombres.
      await db()
        .collection(collection)
        .createIndex({ [`f_${name}`]: 1 }, { name });
    }
  }
}

describe('runDbAudit', () => {
  beforeEach(healthyDb);

  it('una base sana no tiene problemas', async () => {
    const report = await runDbAudit(db());
    expect(report).toMatchObject({ ok: true, issueCount: 0, issues: [] });
  });

  it('detecta un índice que falta, un validador que falta y datos con formato viejo', async () => {
    await db().collection('progresses').dropIndex('progresses_userId_1_date_-1');
    await db().command({ collMod: 'days', validator: {}, validationAction: 'warn' });
    await db().collection('exercises').insertOne({ weight: '60' });

    const report = await runDbAudit(db());
    expect(report.ok).toBe(false);
    expect(report.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'missing_index', collection: 'progresses' }),
        expect.objectContaining({ type: 'missing_validator', collection: 'days' }),
        expect.objectContaining({ type: 'validation_action_not_error', collection: 'days' }),
        expect.objectContaining({ type: 'data_regression', collection: 'exercises', count: 1 }),
      ])
    );
  });

  it('detecta una colección que falta', async () => {
    await db().collection('days').drop();
    const report = await runDbAudit(db());
    expect(report.issues).toContainEqual(expect.objectContaining({ type: 'missing_collection', collection: 'days' }));
  });
});
