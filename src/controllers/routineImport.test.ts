import type { Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../config')>()),
  GROQ_API_KEY: 'test-key',
}));
vi.mock('../services/groqService', () => ({ requestGroqJson: vi.fn(), requestGroqJsonWithVision: vi.fn() }));
const { requestGroqJson, requestGroqJsonWithVision } = await import('../services/groqService');
const routineAiService = await import('../services/routineAiService');
const { generateRoutineFromImportHandler } = await import('./routineController');

const IMAGE = 'data:image/png;base64,AAAA';
const LONG_TEXT = 'Lunes: sentadilla 4x8, prensa 3x12, zancadas 3x10. Martes: press banca 4x8, remo 4x10, dominadas.';

async function callImport(body: Record<string, unknown>) {
  const res = { status: vi.fn(), json: vi.fn() };
  res.status.mockReturnValue(res);
  await generateRoutineFromImportHandler({ userId: 'u1', body } as unknown as Request, res as unknown as Response);
  return { status: res.status.mock.calls[0]?.[0], message: res.json.mock.calls[0]?.[0]?.message };
}

describe('POST /api/routines/generate-from-import: códigos de error', () => {
  beforeEach(() => {
    vi.mocked(requestGroqJson).mockReset();
    vi.mocked(requestGroqJsonWithVision).mockReset();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('sin imágenes ni texto útil responde 400', async () => {
    const { status, message } = await callImport({ extractedText: 'corto' });
    expect(status).toBe(400);
    expect(message).toMatch(/imagen o texto/);
  });

  it('si la IA no lee nada en las imágenes responde 422 con la sugerencia', async () => {
    vi.mocked(requestGroqJsonWithVision).mockResolvedValue('no es json');
    const { status, message } = await callImport({ images: [IMAGE] });
    expect(status).toBe(422);
    expect(message).toMatch(/No se pudo leer la rutina en las imagenes/);
  });

  it('si la IA no interpreta el texto responde 422', async () => {
    vi.mocked(requestGroqJson).mockResolvedValue('no es json');
    const { status, message } = await callImport({ extractedText: LONG_TEXT });
    expect(status).toBe(422);
    expect(message).toMatch(/No se pudo interpretar/);
  });

  it('todas las llamadas a la IA comparten un plazo de 55 s, dentro de los 60 s que Vercel deja a la función', async () => {
    vi.mocked(requestGroqJsonWithVision).mockResolvedValue('no es json');
    vi.mocked(requestGroqJson).mockResolvedValue('no es json');
    const started = Date.now();

    await callImport({ images: [IMAGE], extractedText: LONG_TEXT });

    const deadlines = [
      ...vi.mocked(requestGroqJsonWithVision).mock.calls.map((call) => call[2]),
      ...vi.mocked(requestGroqJson).mock.calls.map((call) => call[1]),
    ];
    expect(deadlines).toHaveLength(3);
    expect(new Set(deadlines).size).toBe(1);
    expect(deadlines[0]).toBeGreaterThanOrEqual(started + 55_000);
    expect(deadlines[0]).toBeLessThanOrEqual(Date.now() + 55_000);
  });

  it('un error inesperado responde 500 sin mostrar el detalle interno', async () => {
    vi.spyOn(routineAiService, 'generateRoutineFromImport').mockRejectedValueOnce(
      new Error('MongoServerError: connection pool requires reset')
    );
    const { status, message } = await callImport({ extractedText: LONG_TEXT });
    expect(status).toBe(500);
    expect(message).toBe('Error al importar rutina');
  });
});
