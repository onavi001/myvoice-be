// Auditoría de la base en solo lectura: `MONGO_URI=... npm run db:health-check`. La misma que hace a diario el aviso
// automático vía GET /api/health/db-audit, pero con el detalle completo.
import mongoose from 'mongoose';
import { runDbAudit } from '../src/services/dbAuditService';

async function main() {
  const mongoUri = process.env.MONGO_URI;
  if (!mongoUri) throw new Error('MONGO_URI is required for DB health check');
  await mongoose.connect(mongoUri, { autoIndex: false });
  try {
    const report = await runDbAudit(mongoose.connection.db!);
    console.log(JSON.stringify(report, null, 2));
    if (!report.ok) process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error) => {
  console.error('[db-health-check] Fatal error:', error);
  process.exit(1);
});
