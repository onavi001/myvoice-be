import { beforeEach, describe, expect, it, vi } from 'vitest';
import { completeGeneratedDays } from './routineAiFallback';
import {
  daysFromGroqContent,
  normalizeGeneratedDay,
  parseGroqJSONContent,
  type GeneratedDay,
} from './routineAiParsing';

vi.mock('./groqService', () => ({ requestGroqJson: vi.fn(), requestGroqJsonWithVision: vi.fn() }));
const { requestGroqJson } = await import('./groqService');
const { generateRoutineDraft } = await import('./routineAiService');

const day = (exercises: Partial<GeneratedDay['exercises'][number]>[], extra: Partial<GeneratedDay> = {}) =>
  ({ dayName: 'Pierna', explanation: '', warmupOptions: [], musclesWorked: [], exercises, ...extra }) as GeneratedDay;

describe('parseGroqJSONContent', () => {
  it('acepta JSON con bloque de código o con texto alrededor', () => {
    expect(parseGroqJSONContent('```json\n{"name":"R","days":[]}\n```')).toEqual({ name: 'R', days: [] });
    expect(parseGroqJSONContent('Aquí tienes: {"days":[{"dayName":"A"}]} ¡suerte!')?.days).toHaveLength(1);
  });

  it('devuelve null si no hay días válidos', () => {
    expect(parseGroqJSONContent('no es json')).toBeNull();
    expect(parseGroqJSONContent('{"name":"sin días"}')).toBeNull();
    expect(daysFromGroqContent(null)).toEqual([]);
  });
});

describe('normalizeGeneratedDay', () => {
  it('rellena valores por defecto seguros', () => {
    const normalized = normalizeGeneratedDay(
      day([{ name: '  ', sets: -1, reps: Number.NaN, repsUnit: 'x' as 'count', weightUnit: 'lb' }], { dayName: '' }),
      2
    );
    expect(normalized.dayName).toBe('Dia 3');
    expect(normalized.exercises[0]).toMatchObject({
      name: 'Ejercicio 1',
      sets: 3,
      reps: 10,
      repsUnit: 'count',
      weightUnit: 'lb',
      completed: false,
      videos: [],
    });
    expect(normalized.exercises[0]._id).toMatch(/^[a-f0-9]{24}$/);
  });
});

describe('completeGeneratedDays', () => {
  const input = { goal: 'hipertrofia' as const, level: 'principiante' as const, equipment: 'gym' as const, notes: '' };

  it('completa días y ejercicios faltantes sin repetir nombres, y recorta los sobrantes', () => {
    const partial = [
      normalizeGeneratedDay(day([{ name: 'Sentadilla', sets: 3, reps: 10 }]), 0),
      normalizeGeneratedDay(day(Array.from({ length: 8 }, (_, i) => ({ name: `E${i}`, sets: 3, reps: 10 }))), 1),
    ];
    const result = completeGeneratedDays(partial, 3, 4, input);

    expect(result).toHaveLength(3);
    expect(result.every((d) => d.exercises.length === 4)).toBe(true);
    const names = result.flatMap((d) => d.exercises.map((e) => e.name));
    expect(new Set(names).size).toBe(names.length);
  });

  it('en casa no sugiere peso; si el pool no alcanza, repite ejercicios en vez de dejar días cortos', () => {
    const result = completeGeneratedDays([], 3, 4, { ...input, equipment: 'casa' });
    expect(result).toHaveLength(3);
    expect(result.every((d) => d.exercises.length === 4 && d.exercises.every((e) => e.weight === 0))).toBe(true);
  });
});

describe('generateRoutineDraft', () => {
  beforeEach(() => vi.mocked(requestGroqJson).mockReset());

  it('si la IA no responde, genera la rutina completa con el pool local', async () => {
    vi.mocked(requestGroqJson).mockResolvedValue(null);
    const draft = await generateRoutineDraft({
      userId: 'u1',
      name: 'Mi rutina',
      goal: 'fuerza',
      level: 'intermedio',
      days: 3,
      equipment: 'gym',
      notes: '',
    });
    expect(draft.name).toBe('Mi rutina (fuerza)');
    expect(draft.days).toHaveLength(3);
    expect(draft.days.every((d) => d.exercises.length > 0)).toBe(true);
  });

  it('usa los días de la IA y completa los que falten', async () => {
    vi.mocked(requestGroqJson).mockResolvedValue(
      JSON.stringify({ days: [{ dayName: 'Empuje IA', exercises: [{ name: 'Press banca', sets: 4, reps: 6 }] }] })
    );
    const draft = await generateRoutineDraft({
      userId: 'u1',
      name: 'Mi rutina',
      goal: 'fuerza',
      level: 'intermedio',
      days: 2,
      equipment: 'gym',
      notes: '',
    });
    expect(draft.days).toHaveLength(2);
    expect(draft.days[0].dayName).toBe('Empuje IA');
    expect(draft.days[0].exercises[0].name).toBe('Press banca');
  });
});
