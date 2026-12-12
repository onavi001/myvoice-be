import { describe, expect, it } from 'vitest';
import { chatBotRequestSchema } from './chatBotValidators';
import { addExerciseSchema, createRoutineSchema, dayInputSchema, renameDaySchema } from './routineValidators';
import { updateProfileSchema } from './profileValidators';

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

describe('addExerciseSchema', () => {
  it('acepta el cuerpo que manda la app y exige nombre', () => {
    expect(addExerciseSchema.safeParse({ name: 'Press', sets: 3, reps: 10 }).success).toBe(true);
    expect(addExerciseSchema.safeParse({ sets: 3 }).success).toBe(false);
    expect(addExerciseSchema.safeParse({ name: 'Press', sets: -1 }).success).toBe(false);
  });

  it('descarta un _id enviado por el cliente', () => {
    const parsed = addExerciseSchema.parse({ _id: '507f1f77bcf86cd799439011', name: 'Press' });
    expect(parsed).not.toHaveProperty('_id');
  });
});

describe('updateProfileSchema', () => {
  it('acepta goals como texto o lista y descarta role y coachId', () => {
    expect(updateProfileSchema.parse({ goals: 'fuerza' }).goals).toBe('fuerza');
    expect(updateProfileSchema.parse({ goals: ['a', 'b'] }).goals).toEqual(['a', 'b']);
    const parsed = updateProfileSchema.parse({ bio: 'hola', role: 'admin', coachId: 'x' });
    expect(parsed).toEqual({ bio: 'hola' });
  });

  it('rechaza objetos donde se espera texto', () => {
    expect(updateProfileSchema.safeParse({ email: { $ne: null } }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ username: 42 }).success).toBe(false);
  });
});

describe('renameDaySchema y dayInputSchema', () => {
  it('exigen dayName de texto', () => {
    expect(renameDaySchema.safeParse({ dayName: 'Pierna' }).success).toBe(true);
    expect(renameDaySchema.safeParse({ dayName: { $set: 1 } }).success).toBe(false);
    expect(dayInputSchema.safeParse({ dayName: 'Pierna' }).success).toBe(true);
    expect(dayInputSchema.safeParse({}).success).toBe(false);
  });
});
