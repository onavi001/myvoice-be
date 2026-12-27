// Lo que se manda a la IA al generar o importar una rutina: tamaño y valores permitidos.
import type { Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../config')>()),
  GROQ_API_KEY: 'test-key',
}));
vi.mock('../services/groqService', () => ({ requestGroqJson: vi.fn(), requestGroqJsonWithVision: vi.fn() }));
vi.mock('../services/trainingProfileService', () => ({ upsertTrainingProfileService: vi.fn() }));
const { requestGroqJson } = await import('../services/groqService');
const { generateRoutine, generateRoutineFromImportHandler } = await import('./routineController');

type Handler = typeof generateRoutine;

async function call(handler: Handler, body: Record<string, unknown>) {
  const res = { status: vi.fn(), json: vi.fn() };
  res.status.mockReturnValue(res);
  await handler({ userId: 'u1', body } as unknown as Request, res as unknown as Response);
  return { status: res.status.mock.calls[0]?.[0], message: res.json.mock.calls[0]?.[0]?.message };
}

const LONG_TEXT = 'Lunes: sentadilla 4x8, prensa 3x12, zancadas 3x10. Martes: press banca 4x8, remo 4x10, dominadas.';

describe('POST /api/routines/generate', () => {
  beforeEach(() => {
    vi.mocked(requestGroqJson).mockReset().mockResolvedValue(null);
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('con datos normales genera la rutina', async () => {
    const { status } = await call(generateRoutine, {
      name: 'Fuerza',
      goal: 'fuerza',
      days: 3,
      notes: 'Rodilla delicada',
    });
    expect(status).toBe(200);
  });

  it('un principiante sin notas recibe el plan de inicio sin IA y no gasta su cuota', async () => {
    const res = { status: vi.fn(), json: vi.fn(), locals: { refundAiQuota: vi.fn() } };
    res.status.mockReturnValue(res);
    await generateRoutine(
      {
        userId: 'u1',
        body: { name: 'Empiezo', goal: 'fuerza', level: 'principiante', days: 2, equipment: 'gym' },
      } as unknown as Request,
      res as unknown as Response
    );
    expect(res.status).toHaveBeenCalledWith(200);
    const data = res.json.mock.calls[0][0].data;
    expect(data.starterPlan).toBe(true);
    expect(data.userId).toBe('u1');
    expect(data.name).toBe('Empiezo (fuerza)');
    expect(data.days).toHaveLength(2);
    expect(requestGroqJson).not.toHaveBeenCalled();
    expect(res.locals.refundAiQuota).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['notas demasiado largas', { notes: 'a'.repeat(1001) }, 'Notas: máximo 1000 caracteres'],
    ['un nombre demasiado largo', { name: 'a'.repeat(121) }, 'Nombre: máximo 120 caracteres'],
    ['un objetivo que no existe', { goal: 'volar' }, 'Datos de rutina inválidos'],
    ['notas que no son texto', { notes: { $ne: 1 } }, 'Datos de rutina inválidos'],
  ])('rechaza %s sin llamar a la IA', async (_label, body, message) => {
    const result = await call(generateRoutine, body);
    expect(result).toEqual({ status: 400, message });
    expect(requestGroqJson).not.toHaveBeenCalled();
  });
});

describe('POST /api/routines/generate-from-import', () => {
  beforeEach(() => {
    vi.mocked(requestGroqJson).mockReset().mockResolvedValue(null);
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('si la IA no responde (cupo de Groq agotado) entrega la rutina base, lo marca y no gasta la cuota', async () => {
    vi.mocked(requestGroqJson).mockRejectedValue(new Error('Groq request failed with status 429'));
    const res = { status: vi.fn(), json: vi.fn(), locals: { refundAiQuota: vi.fn() } };
    res.status.mockReturnValue(res);
    await generateRoutine(
      { userId: 'u1', body: { name: 'Fuerza', goal: 'fuerza', level: 'intermedio', days: 3 } } as unknown as Request,
      res as unknown as Response
    );
    expect(res.status).toHaveBeenCalledWith(200);
    const data = res.json.mock.calls[0][0].data;
    expect(data.aiFallback).toBe(true);
    expect(data.days).toHaveLength(3);
    expect(res.locals.refundAiQuota).toHaveBeenCalledTimes(1);
  });

  it('rechaza notas demasiado largas sin llamar a la IA', async () => {
    const result = await call(generateRoutineFromImportHandler, { extractedText: LONG_TEXT, notes: 'a'.repeat(1001) });
    expect(result).toEqual({ status: 400, message: 'Notas: máximo 1000 caracteres' });
    expect(requestGroqJson).not.toHaveBeenCalled();
  });

  it('rechaza un texto que no es texto', async () => {
    const result = await call(generateRoutineFromImportHandler, { extractedText: 42 });
    expect(result.status).toBe(400);
  });
});
