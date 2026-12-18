// Cabeceras de seguridad en todas las respuestas de la API, también en los errores.
import express from 'express';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applySecurityHeaders } from './securityHeaders';

let server: Server;
let baseUrl: string;

beforeAll(() => {
  const app = express();
  applySecurityHeaders(app);
  app.get('/api/ok', (_req, res) => res.json({ message: 'ok', data: null, error: null }));
  server = app.listen(0);
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.close();
});

describe('cabeceras de seguridad', () => {
  it.each(['/api/ok', '/api/no-existe'])('%s no anuncia Express y no deja interpretar el contenido', async (path) => {
    const res = await fetch(`${baseUrl}${path}`);
    expect(res.headers.get('x-powered-by')).toBeNull();
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('referrer-policy')).toBe('no-referrer');
  });
});
