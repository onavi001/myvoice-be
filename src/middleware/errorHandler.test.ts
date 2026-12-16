// Errores que no llegan a ningún controlador: cuerpo ilegible, demasiado grande o ruta inexistente.
import express from 'express';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { apiNotFound, errorHandler } from './errorHandler';

let server: Server;
let baseUrl: string;

beforeAll(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const app = express();
  app.use(express.json({ limit: '1kb' }));
  app.post('/api/eco', (req, res) => res.json({ message: 'ok', data: req.body, error: null }));
  app.get('/api/falla', () => {
    throw new Error('detalle interno de la base de datos');
  });
  app.use('/api', apiNotFound);
  app.use(errorHandler);
  server = app.listen(0);
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.close();
  vi.restoreAllMocks();
});

const postRaw = (body: string) =>
  fetch(`${baseUrl}/api/eco`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });

describe('errorHandler', () => {
  it('un JSON mal formado responde 400 en español, sin el detalle del parser', async () => {
    const res = await postRaw('{"nombre": ');
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      message: 'El cuerpo de la solicitud no es un JSON válido',
      data: null,
      error: null,
    });
  });

  it('un cuerpo demasiado grande responde 413 en español', async () => {
    const res = await postRaw(JSON.stringify({ texto: 'x'.repeat(2000) }));
    expect(res.status).toBe(413);
    expect((await res.json()).message).toBe('La solicitud es demasiado grande');
  });

  it('un error inesperado responde 500 sin filtrar su mensaje', async () => {
    const res = await fetch(`${baseUrl}/api/falla`);
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.message).toBe('Error interno del servidor');
    expect(JSON.stringify(body)).not.toContain('base de datos');
  });

  it('una ruta de la API que no existe responde 404 en JSON', async () => {
    const res = await fetch(`${baseUrl}/api/no-existe`);
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(await res.json()).toEqual({ message: 'Ruta no encontrada', data: null, error: null });
  });

  it('un cuerpo válido sigue llegando al controlador', async () => {
    const res = await postRaw(JSON.stringify({ nombre: 'Ana' }));
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual({ nombre: 'Ana' });
  });
});
