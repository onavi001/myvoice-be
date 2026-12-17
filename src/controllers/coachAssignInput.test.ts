// Al asignar una rutina, el mensaje para el cliente debe ser texto: otro tipo es un 400, no un error del servidor.
import type { Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/coachService', () => ({ assignClientRoutineService: vi.fn() }));
const { assignClientRoutineService } = await import('../services/coachService');
const { assignClientRoutine } = await import('./coachController');

const CLIENT_ID = 'a'.repeat(24);
const ROUTINE_ID = 'b'.repeat(24);

async function call(body: Record<string, unknown>) {
  const res = { status: vi.fn(), json: vi.fn() };
  res.status.mockReturnValue(res);
  await assignClientRoutine(
    { userId: 'c'.repeat(24), params: { clientId: CLIENT_ID }, body } as unknown as Request,
    res as unknown as Response
  );
  return { status: res.status.mock.calls[0]?.[0], message: res.json.mock.calls[0]?.[0]?.message };
}

describe('POST /api/clients/:clientId/routines', () => {
  beforeEach(() => {
    vi.mocked(assignClientRoutineService).mockReset().mockResolvedValue({ ok: true, data: {} });
  });

  it.each([
    ['sin mensaje', undefined],
    ['con mensaje', 'Vamos con todo'],
  ])('asigna la rutina %s', async (_label, message) => {
    const { status } = await call({ routineId: ROUTINE_ID, name: 'Semana 1', message });
    expect(status).toBe(201);
    expect(assignClientRoutineService).toHaveBeenCalledWith(
      expect.any(String),
      CLIENT_ID,
      ROUTINE_ID,
      'Semana 1',
      message
    );
  });

  it.each([
    ['un número', 123],
    ['un objeto', { $ne: 1 }],
    ['una lista', ['hola']],
  ])('rechaza un mensaje que es %s', async (_label, message) => {
    const result = await call({ routineId: ROUTINE_ID, name: 'Semana 1', message });
    expect(result).toEqual({ status: 400, message: 'El mensaje debe ser texto' });
    expect(assignClientRoutineService).not.toHaveBeenCalled();
  });
});
