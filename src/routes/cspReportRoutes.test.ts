// Informes de la política CSP de la web: se agrupan sin guardar URLs completas ni datos del usuario.
import express from 'express';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import CspReport, { CSP_REPORT_MAX_GROUPS } from '../models/CspReport';
import cspReportRoutes from './cspReportRoutes';

let mongo: MongoMemoryServer;
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await CspReport.init();
  const app = express();
  app.use(express.json());
  app.use('/api/csp-report', cspReportRoutes);
  server = app.listen(0);
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.close();
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await CspReport.deleteMany({});
});

const post = (body: unknown, contentType = 'application/csp-report') =>
  fetch(`${baseUrl}/api/csp-report`, {
    method: 'POST',
    headers: { 'Content-Type': contentType },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

const legacyReport = (overrides: Record<string, string> = {}) => ({
  'csp-report': {
    'document-uri': 'https://myvoice-fit.netlify.app/routine/65f0a1b2c3d4e5f678901234?token=secreto',
    'effective-directive': 'script-src-elem',
    'violated-directive': 'script-src-elem',
    'blocked-uri': 'https://ads.example.com/tag.js?user=ana@correo.com',
    ...overrides,
  },
});

describe('POST /api/csp-report', () => {
  it('guarda solo la directiva, el origen bloqueado y la ruta sin ids ni parámetros', async () => {
    const res = await post(legacyReport());

    expect(res.status).toBe(204);
    const saved = await CspReport.find().lean();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      directive: 'script-src-elem',
      blocked: 'https://ads.example.com',
      page: '/routine/:id',
      count: 1,
    });
    expect(JSON.stringify(saved)).not.toMatch(/secreto|ana@correo|tag\.js/);
  });

  it('agrupa los informes repetidos y cuenta cuántas veces llegaron', async () => {
    await post(legacyReport());
    await post(legacyReport());
    await post(legacyReport({ 'document-uri': 'https://myvoice-fit.netlify.app/routine/65f0a1b2c3d4e5f678909999' }));

    const saved = await CspReport.find().lean();
    expect(saved).toHaveLength(1);
    expect(saved[0].count).toBe(3);
  });

  it('acepta el formato nuevo de la Reporting API y los bloqueos inline o eval', async () => {
    const res = await post(
      [
        {
          type: 'csp-violation',
          body: {
            documentURL: 'https://myvoice-fit.netlify.app/',
            effectiveDirective: 'script-src',
            blockedURL: 'eval',
          },
        },
        { type: 'deprecation', body: { id: 'x' } },
      ],
      'application/reports+json'
    );

    expect(res.status).toBe(204);
    const saved = await CspReport.find().lean();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ directive: 'script-src', blocked: 'eval', page: '/' });
  });

  it('responde 204 sin guardar nada si el cuerpo no es un informe', async () => {
    for (const body of ['no es json', { hola: 1 }, { 'csp-report': 'x' }, []]) {
      const res = await post(body);
      expect(res.status).toBe(204);
    }
    expect(await CspReport.countDocuments()).toBe(0);
  });

  it(`deja de crear grupos nuevos al llegar a ${CSP_REPORT_MAX_GROUPS}, pero sigue contando los existentes`, async () => {
    await CspReport.insertMany(
      Array.from({ length: CSP_REPORT_MAX_GROUPS }, (_, i) => ({
        key: `img-src|https://h${i}.example.com|/`,
        directive: 'img-src',
        blocked: `https://h${i}.example.com`,
        page: '/',
        count: 1,
      }))
    );

    await post(legacyReport({ 'blocked-uri': 'https://nuevo.example.com/a.js' }));
    await post(
      legacyReport({
        'document-uri': 'https://myvoice-fit.netlify.app/',
        'effective-directive': 'img-src',
        'blocked-uri': 'https://h0.example.com/x.png',
      })
    );

    expect(await CspReport.countDocuments()).toBe(CSP_REPORT_MAX_GROUPS);
    expect(await CspReport.exists({ blocked: 'https://nuevo.example.com' })).toBeNull();
    expect((await CspReport.findOne({ blocked: 'https://h0.example.com' }).lean())?.count).toBe(2);
  });
});
