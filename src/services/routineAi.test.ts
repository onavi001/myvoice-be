import { beforeEach, describe, expect, it, vi } from 'vitest';
import { completeGeneratedDays } from './routineAiFallback';
import {
  daysFromGroqContent,
  normalizeGeneratedDay,
  parseGroqJSONContent,
  type GeneratedDay,
} from './routineAiParsing';
import { createRoutineSchema, dayInputSchema } from '../validators/routineValidators';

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
    expect(normalized.dayName).toBe('Día 3');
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

describe('valores raros de la IA', () => {
  // Lo que devuelve la IA se guarda después tal cual con el validador de rutinas: tiene que pasarlo.
  const messyDay = {
    dayName: 7,
    explanation: null,
    warmupOptions: ['Movilidad', 3, null, ''],
    musclesWorked: 'Piernas',
    exercises: [
      null,
      'Sentadilla',
      {
        name: 12,
        muscleGroup: ['Piernas', 5, null],
        sets: 3.6,
        reps: '12',
        weight: -5,
        rest: 90,
        tips: ['Espalda recta', 1, null],
        notes: 4,
        circuitId: { id: 'a' },
      },
      { name: 'Zancada', sets: 0.4, reps: 1e9, weight: '20', rest: '', tips: 'no es lista' },
    ],
  } as unknown as GeneratedDay;

  it('recorta lo que la IA genera de más para que el día se pueda guardar', () => {
    const long = (length: number) => 'a'.repeat(length);
    const hugeDay = {
      dayName: long(500),
      explanation: long(9000),
      warmupOptions: Array(40).fill(long(300)),
      musclesWorked: Array(40).fill('Piernas'),
      exercises: [
        {
          name: long(500),
          weight: 9000,
          notes: long(9000),
          rest: long(300),
          tips: Array(40).fill(long(900)),
          muscleGroup: [long(300)],
        },
      ],
    } as unknown as GeneratedDay;

    const normalized = normalizeGeneratedDay(hugeDay, 0);

    const parsed = dayInputSchema.safeParse(normalized);
    expect(parsed.success ? [] : parsed.error.issues).toEqual([]);
    expect(normalized.exercises[0].tips).toHaveLength(30);
    expect(normalized.exercises[0].weight).toBe(0);
  });

  it('recorta días y ejercicios de más para que la rutina se pueda guardar', () => {
    const content = JSON.stringify({
      days: Array.from({ length: 70 }, (_, i) => ({
        dayName: `D${i}`,
        exercises: Array.from({ length: 60 }, () => ({ name: 'Sentadilla', sets: 3, reps: 10 })),
      })),
    });

    const days = daysFromGroqContent(content);

    expect(days).toHaveLength(60);
    expect(days[0].exercises).toHaveLength(50);
    const parsed = createRoutineSchema.safeParse({ name: 'Importada', days });
    expect(parsed.success ? [] : parsed.error.issues).toEqual([]);
  });

  it('normalizeGeneratedDay produce un día que el validador de rutinas acepta', () => {
    const normalized = normalizeGeneratedDay(messyDay, 0);
    const parsed = dayInputSchema.safeParse(normalized);
    expect(parsed.success ? [] : parsed.error.issues).toEqual([]);
    expect(normalized.dayName).toBe('7');
    expect(normalized.warmupOptions).toEqual(['Movilidad', '3']);
    expect(normalized.exercises).toHaveLength(3);
    expect(normalized.exercises[0]).toMatchObject({ name: 'Sentadilla', sets: 3, reps: 10 });
    expect(normalized.exercises[1]).toMatchObject({
      name: '12',
      muscleGroup: ['Piernas', '5'],
      sets: 4,
      reps: 12,
      weight: 0,
      rest: '90',
      tips: ['Espalda recta', '1'],
      notes: '4',
      circuitId: '',
    });
    expect(normalized.exercises[2]).toMatchObject({
      name: 'Zancada',
      sets: 3,
      reps: 10,
      weight: 20,
      rest: '60',
      tips: [],
    });
  });

  it('un día que no es objeto no rompe la generación', () => {
    const parsed = dayInputSchema.safeParse(normalizeGeneratedDay(null as unknown as GeneratedDay, 1));
    expect(parsed.success).toBe(true);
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

describe('tildes en español', () => {
  const unaccented = /\b(Dia|Gluteos?|Triceps|Biceps|Cuadriceps|Sesion|Activacion|Escapulas|retraidas)\b/;
  const texts = (days: Array<ReturnType<typeof normalizeGeneratedDay>>) =>
    days.flatMap((d) => [
      d.dayName,
      d.explanation,
      ...d.warmupOptions,
      ...d.musclesWorked,
      ...d.exercises.flatMap((e) => [e.name, ...e.muscleGroup, ...e.tips]),
    ]);

  it('la rutina del pool local lleva tildes en días, músculos, ejercicios y textos', async () => {
    vi.mocked(requestGroqJson).mockResolvedValue(null);
    for (const equipment of ['gym', 'casa', 'pesas'] as const) {
      const draft = await generateRoutineDraft({
        userId: 'u1',
        name: 'Mi rutina',
        goal: 'hipertrofia',
        level: 'principiante',
        days: 5,
        equipment,
        notes: '',
      });
      const all = texts(draft.days);
      expect(all.filter((t) => unaccented.test(t))).toEqual([]);
      expect(draft.days[0].dayName).toBe('Día 1');
    }
  });

  it('corrige las tildes que la IA omite en días, músculos y nombres de ejercicio', () => {
    const normalized = normalizeGeneratedDay(
      day(
        [
          {
            name: 'Curl biceps',
            muscleGroup: ['Biceps', 'triceps', 'Gluteos', 'Cuadriceps', 'Espalda'],
            sets: 3,
            reps: 10,
          },
        ],
        { dayName: 'Dia 2 - Torso', musclesWorked: ['Biceps femoral', 'Gluteo medio'] }
      ),
      1
    );
    expect(normalized.dayName).toBe('Día 2 - Torso');
    expect(normalized.musclesWorked).toEqual(['Bíceps femoral', 'Glúteo medio']);
    expect(normalized.exercises[0].name).toBe('Curl bíceps');
    expect(normalized.exercises[0].muscleGroup).toEqual(['Bíceps', 'tríceps', 'Glúteos', 'Cuádriceps', 'Espalda']);
  });

  it('no toca palabras que solo contienen esas letras', () => {
    const normalized = normalizeGeneratedDay(
      day([{ name: 'Diagonal con banda', sets: 3, reps: 10 }], { dayName: 'Diario' }),
      0
    );
    expect(normalized.dayName).toBe('Diario');
    expect(normalized.exercises[0].name).toBe('Diagonal con banda');
  });
});

describe('variedad del pool local y ejercicios por tiempo', () => {
  const draftFor = async (
    equipment: 'gym' | 'casa' | 'pesas',
    goal: 'hipertrofia' | 'fuerza' | 'resistencia',
    days: number
  ) => {
    vi.mocked(requestGroqJson).mockResolvedValue(null);
    return generateRoutineDraft({
      userId: 'u1',
      name: 'Mi rutina',
      goal,
      level: 'principiante',
      days,
      equipment,
      notes: '',
    });
  };
  const namesOf = (d: { exercises: Array<{ name: string }> }) => d.exercises.map((e) => e.name);

  it('ningún día repite exactamente otro y días seguidos no comparten ejercicios', async () => {
    for (const [equipment, goal] of (['gym', 'casa', 'pesas'] as const).flatMap((eq) =>
      (['hipertrofia', 'fuerza', 'resistencia'] as const).map((g) => [eq, g] as const)
    )) {
      const draft = await draftFor(equipment, goal, 6);
      const days = draft.days.map((d) => namesOf(d).slice().sort().join('|'));
      expect(new Set(days).size, `${equipment} ${goal}`).toBe(days.length);
      for (let i = 1; i < draft.days.length; i += 1) {
        const prev = new Set(namesOf(draft.days[i - 1]));
        expect(
          namesOf(draft.days[i]).filter((n) => prev.has(n)),
          `${equipment} ${goal} día ${i + 1}`
        ).toEqual([]);
      }
      for (const d of draft.days) expect(new Set(namesOf(d)).size).toBe(d.exercises.length);
    }
  });

  it('la plancha va en segundos con cualquier objetivo y sin peso', async () => {
    for (const goal of ['hipertrofia', 'fuerza', 'resistencia'] as const) {
      for (const equipment of ['gym', 'casa'] as const) {
        const draft = await draftFor(equipment, goal, 7);
        const planks = draft.days.flatMap((d) => d.exercises).filter((e) => /plancha/i.test(e.name));
        expect(planks.length, `${goal} ${equipment}`).toBeGreaterThan(0);
        for (const plank of planks)
          expect(plank, `${goal} ${equipment}`).toMatchObject({ repsUnit: 'seconds', weight: 0 });
      }
    }
  });

  it('si la IA pone la plancha en repeticiones, se pasa a segundos', () => {
    const normalized = normalizeGeneratedDay(
      day([
        { name: 'Plancha lateral', sets: 3, reps: 30, repsUnit: 'count' },
        { name: 'Sentadilla isométrica', sets: 3, reps: 45, repsUnit: 'count' },
        { name: 'Press banca', sets: 3, reps: 10, repsUnit: 'count' },
      ]),
      0
    );
    expect(normalized.exercises.map((e) => e.repsUnit)).toEqual(['seconds', 'seconds', 'count']);
  });
});
