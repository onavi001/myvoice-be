import type { mongo } from 'mongoose';

type Db = mongo.Db;

/**
 * Auditoría de la estructura de la base (solo lectura): colecciones con validador estricto, índices esperados y
 * datos con formato viejo. La usan `GET /api/health/db-audit` (aviso automático diario) y `npm run db:health-check`.
 */
export const REQUIRED_COLLECTIONS = ['users', 'exercises', 'days', 'routines', 'progresses'];

export const EXPECTED_INDEXES: Record<string, string[]> = {
  users: ['_id_', 'email_1'],
  exercises: ['_id_'],
  days: ['_id_'],
  routines: ['_id_', 'routines_userId_1', 'routines_couchId_1'],
  progresses: [
    '_id_',
    'progresses_userId_1_date_-1',
    'progresses_userId_1_routineId_1_date_-1',
    'progresses_routineId_1_dayId_1',
  ],
  coachrequests: ['_id_', 'coachrequests_userId_1_coachId_1', 'coachrequests_status_1_createdAt_-1'],
  admincoachrequests: ['_id_', 'admincoachrequests_userId_1_status_1_createdAt_-1'],
  videos: ['_id_', 'videos_url_1'],
};

/** Datos que no deberían existir: campos con el tipo equivocado o que ya no se usan. */
const DATA_REGRESSIONS: Array<{ collection: string; filter: Record<string, unknown>; detail: string }> = [
  { collection: 'exercises', filter: { weight: { $type: 'string' } }, detail: 'exercises.weight is string' },
  { collection: 'exercises', filter: { weight: null }, detail: 'exercises.weight is null' },
  { collection: 'progresses', filter: { weight: { $type: 'string' } }, detail: 'progresses.weight is string' },
  { collection: 'progresses', filter: { weight: null }, detail: 'progresses.weight is null' },
  { collection: 'progresses', filter: { name: { $exists: true } }, detail: "Legacy field 'name' still exists" },
  { collection: 'progresses', filter: { dayIndex: { $exists: true } }, detail: "Legacy field 'dayIndex' still exists" },
  {
    collection: 'progresses',
    filter: { exerciseIndex: { $exists: true } },
    detail: "Legacy field 'exerciseIndex' still exists",
  },
];

export type DbAuditIssue = {
  type:
    'missing_collection' | 'missing_validator' | 'validation_action_not_error' | 'missing_index' | 'data_regression';
  collection: string;
  detail: string;
  count?: number;
};

export type DbAuditReport = {
  db: string;
  checkedAt: string;
  ok: boolean;
  issueCount: number;
  issues: DbAuditIssue[];
};

export async function runDbAudit(db: Db): Promise<DbAuditReport> {
  const issues: DbAuditIssue[] = [];
  const infos = await db.listCollections({}, { nameOnly: false }).toArray();
  const infoByName = new Map(infos.map((info) => [info.name, info as { options?: Record<string, unknown> }]));

  for (const name of REQUIRED_COLLECTIONS) {
    const info = infoByName.get(name);
    if (!info) {
      issues.push({ type: 'missing_collection', collection: name, detail: 'Collection does not exist' });
      continue;
    }
    const options = info.options ?? {};
    const validator = options.validator as Record<string, unknown> | undefined;
    if (!validator || Object.keys(validator).length === 0) {
      issues.push({ type: 'missing_validator', collection: name, detail: 'No validator configured' });
    }
    if (options.validationAction !== 'error') {
      issues.push({
        type: 'validation_action_not_error',
        collection: name,
        detail: `validationAction is '${String(options.validationAction ?? 'undefined')}'`,
      });
    }
  }

  for (const [collection, expected] of Object.entries(EXPECTED_INDEXES)) {
    if (!infoByName.has(collection)) continue;
    const names = (await db.collection(collection).indexes()).map((index) => index.name);
    for (const name of expected) {
      if (!names.includes(name)) issues.push({ type: 'missing_index', collection, detail: `Missing index '${name}'` });
    }
  }

  for (const { collection, filter, detail } of DATA_REGRESSIONS) {
    if (!infoByName.has(collection)) continue;
    const count = await db.collection(collection).countDocuments(filter);
    if (count > 0) issues.push({ type: 'data_regression', collection, detail, count });
  }

  return {
    db: db.databaseName,
    checkedAt: new Date().toISOString(),
    ok: issues.length === 0,
    issueCount: issues.length,
    issues,
  };
}
