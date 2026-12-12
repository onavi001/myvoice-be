import { describe, expect, it } from 'vitest';
import { chatBotRequestSchema } from './chatBotValidators';
import { createRoutineSchema } from './routineValidators';

describe('createRoutineSchema', () => {
  it('descarta couchId enviado por el cliente', () => {
    const parsed = createRoutineSchema.parse({ name: 'Rutina', couchId: '507f1f77bcf86cd799439011', days: [] });
    expect(parsed).not.toHaveProperty('couchId');
  });

  it('aplica valores por defecto en días', () => {
    const parsed = createRoutineSchema.parse({ name: 'Rutina', days: [{ dayName: 'Lunes' }] });
    expect(parsed.days[0]).toMatchObject({ musclesWorked: [], warmupOptions: [], explanation: '', exercises: [] });
  });

  it('exige nombre', () => {
    expect(createRoutineSchema.safeParse({ name: '', days: [] }).success).toBe(false);
  });
});

describe('chatBotRequestSchema', () => {
  it('recorta el prompt', () => {
    expect(chatBotRequestSchema.parse({ prompt: '  hola  ' }).prompt).toBe('hola');
  });

  it.each([
    [{}, 'Prompt inválido'],
    [{ prompt: 42 }, 'Prompt inválido'],
    [{ prompt: '   ' }, 'Prompt inválido'],
    [{ prompt: 'a'.repeat(501) }, 'Prompt demasiado largo (máximo 500 caracteres)'],
  ])('rechaza %j con "%s"', (body, message) => {
    const result = chatBotRequestSchema.safeParse(body);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(message);
  });
});
