// "Plan de inicio": rutinas probadas para quien empieza, al instante y sin IA.
import { describe, expect, it } from 'vitest';
import {
  buildIntermediateRoutine,
  buildStarterRoutine,
  inferStarterInput,
  shouldUseStarterPlan,
  type StarterPlanInput,
} from './starterPlans';

const base: StarterPlanInput = {
  name: 'Mi rutina',
  goal: 'hipertrofia',
  days: 3,
  equipment: 'gym',
  focus: 'equilibrado',
  sessionDurationMin: 45,
  heightCm: 170,
  weightKg: 70,
};

const LOWER = ['Piernas', 'Glúteos', 'Isquiotibiales', 'Pantorrillas', 'Cuádriceps', 'Abductores'];
const UPPER = ['Pecho', 'Espalda', 'Hombros', 'Bíceps', 'Tríceps'];

function strengthDays(input: Partial<StarterPlanInput> = {}) {
  return buildStarterRoutine({ ...base, ...input }).days.filter((day) => !day.dayName.includes('Cardio'));
}

function countMuscles(input: Partial<StarterPlanInput>, group: string[]) {
  return strengthDays(input)
    .flatMap((day) => day.exercises)
    .filter((exercise) => exercise.muscleGroup.some((muscle) => group.includes(muscle))).length;
}

describe('shouldUseStarterPlan', () => {
  it('se usa con principiantes sin notas', () => {
    expect(shouldUseStarterPlan({ level: 'principiante', notes: '' })).toBe(true);
    expect(shouldUseStarterPlan({ level: 'principiante', notes: '   ' })).toBe(true);
  });

  it('con notas (lesiones, gustos) o más experiencia se usa la IA', () => {
    expect(shouldUseStarterPlan({ level: 'principiante', notes: 'me duele la rodilla' })).toBe(false);
    expect(shouldUseStarterPlan({ level: 'intermedio', notes: '' })).toBe(false);
    expect(shouldUseStarterPlan({ level: 'avanzado', notes: '' })).toBe(false);
  });
});

describe('buildStarterRoutine', () => {
  it('arma un día por cada día de la semana con ejercicios completos', () => {
    const routine = buildStarterRoutine(base);
    expect(routine.name).toBe('Mi rutina (hipertrofia)');
    expect(routine.days).toHaveLength(3);
    for (const day of routine.days) {
      expect(day._id).toMatch(/^[a-f0-9]{24}$/);
      expect(day.explanation.length).toBeGreaterThan(20);
      expect(day.warmupOptions.length).toBeGreaterThan(0);
      expect(day.musclesWorked.length).toBeGreaterThan(0);
      expect(day.exercises).toHaveLength(5);
      const names = day.exercises.map((exercise) => exercise.name);
      expect(new Set(names).size).toBe(names.length);
      for (const exercise of day.exercises) {
        expect(exercise._id).toMatch(/^[a-f0-9]{24}$/);
        expect(exercise.sets).toBeGreaterThanOrEqual(1);
        expect(exercise.sets).toBeLessThanOrEqual(4);
        expect(exercise.reps).toBeGreaterThan(0);
        expect(exercise.tips[0]?.length).toBeGreaterThan(5);
        expect(exercise.muscleGroup.length).toBeGreaterThan(0);
        expect(exercise.weight).toBe(0);
        expect(exercise.completed).toBe(false);
        expect(Number(exercise.rest)).toBeGreaterThan(0);
      }
    }
  });

  it('los ejercicios cronometrados van en segundos', () => {
    const plank = buildStarterRoutine(base)
      .days.flatMap((day) => day.exercises)
      .find((exercise) => exercise.name.startsWith('Plancha'));
    expect(plank?.repsUnit).toBe('seconds');
    expect(plank?.reps).toBeGreaterThanOrEqual(20);
  });

  it('el tiempo por sesión decide cuántos ejercicios hay', () => {
    expect(strengthDays({ sessionDurationMin: 30 })[0].exercises).toHaveLength(4);
    expect(strengthDays({ sessionDurationMin: 45 })[0].exercises).toHaveLength(5);
    expect(strengthDays({ sessionDurationMin: 60 })[0].exercises).toHaveLength(6);
    expect(strengthDays({ sessionDurationMin: 120 })[0].exercises).toHaveLength(6);
  });

  it('en casa sin equipo solo usa el peso del cuerpo y cosas de casa', () => {
    const names = strengthDays({ equipment: 'casa', sessionDurationMin: 60 })
      .flatMap((day) => day.exercises)
      .map((exercise) => exercise.name.toLowerCase());
    for (const name of names) expect(name).not.toMatch(/mancuerna|máquina|polea|barra|banda|prensa|jalón/);
  });

  it('en casa con pesas no usa máquinas', () => {
    const names = strengthDays({ equipment: 'pesas', sessionDurationMin: 60 })
      .flatMap((day) => day.exercises)
      .map((exercise) => exercise.name.toLowerCase());
    for (const name of names) expect(name).not.toMatch(/máquina|polea|prensa|jalón/);
  });

  it('el enfoque cambia el reparto entre pierna y tren superior', () => {
    for (const days of [2, 3, 4]) {
      const legs = countMuscles({ days, focus: 'pierna_gluteo' }, LOWER);
      const upper = countMuscles({ days, focus: 'tren_superior' }, LOWER);
      expect(legs).toBeGreaterThan(upper);
      expect(countMuscles({ days, focus: 'tren_superior' }, UPPER)).toBeGreaterThan(
        countMuscles({ days, focus: 'pierna_gluteo' }, UPPER)
      );
    }
    const glutes = strengthDays({ focus: 'pierna_gluteo' })
      .flatMap((day) => day.exercises)
      .filter((exercise) => exercise.muscleGroup.includes('Glúteos'));
    expect(glutes.length).toBeGreaterThanOrEqual(5);
  });

  it('con 4 días alterna pierna y tren superior', () => {
    const names = strengthDays({ days: 4 }).map((day) => day.dayName);
    expect(names).toEqual(['Pierna A', 'Tren superior A', 'Pierna B', 'Tren superior B']);
  });

  it('de 5 a 7 días, los días extra son de cardio suave y movilidad', () => {
    for (const [days, cardio] of [
      [5, 1],
      [6, 2],
      [7, 3],
    ] as const) {
      const routine = buildStarterRoutine({ ...base, days });
      expect(routine.days).toHaveLength(days);
      expect(routine.days.filter((day) => day.dayName === 'Cardio suave y movilidad')).toHaveLength(cardio);
    }
  });

  it('para mejorar la condición física añade cardio al final', () => {
    for (const day of strengthDays({ goal: 'resistencia' })) {
      const last = day.exercises[day.exercises.length - 1];
      expect(last.muscleGroup).toContain('Cardio');
      expect(last.repsUnit).toBe('seconds');
    }
  });

  it('el objetivo cambia series, repeticiones y descanso', () => {
    const first = (goal: StarterPlanInput['goal']) => strengthDays({ goal })[0].exercises[0];
    expect(first('fuerza')).toMatchObject({ reps: 8, rest: '120' });
    expect(first('hipertrofia')).toMatchObject({ reps: 10, rest: '90' });
    expect(first('resistencia')).toMatchObject({ reps: 15, rest: '45' });
  });

  it('con obesidad usa variantes de bajo impacto', () => {
    const all = (input: Partial<StarterPlanInput>) =>
      buildStarterRoutine({ ...base, ...input })
        .days.flatMap((day) => day.exercises)
        .map((exercise) => exercise.name);
    const heavy = { heightCm: 165, weightKg: 100, sessionDurationMin: 60 };
    for (const equipment of ['gym', 'casa', 'pesas'] as const) {
      const names = all({ ...heavy, equipment, goal: 'resistencia', focus: 'pierna_gluteo', days: 4 });
      expect(names.some((name) => /zancada|jumping|salto/i.test(name))).toBe(false);
      expect(names).toContain('Plancha con rodillas apoyadas');
    }
    expect(all({ equipment: 'casa', goal: 'resistencia' })).toContain('Jumping jacks');
  });

  it('es estable: las mismas respuestas dan la misma rutina', () => {
    const names = () =>
      buildStarterRoutine(base)
        .days.flatMap((day) => day.exercises)
        .map((exercise) => exercise.name);
    expect(names()).toEqual(names());
  });
});

describe('buildIntermediateRoutine (graduación)', () => {
  const names = (routine: ReturnType<typeof buildIntermediateRoutine>) =>
    routine.days.flatMap((day) => day.exercises.map((exercise) => exercise.name));

  it('mantiene los días y el enfoque, con variantes más difíciles en los básicos', () => {
    const input = { ...base, equipment: 'casa' as const };
    const starter = buildStarterRoutine(input);
    const next = buildIntermediateRoutine(input);

    expect(next.days.map((day) => day.dayName)).toEqual(starter.days.map((day) => day.dayName));
    expect(names(next)).toContain('Flexiones');
    expect(names(next)).toContain('Sentadilla búlgara');
    expect(names(next)).not.toContain('Flexiones inclinadas');
  });

  it('sube el volumen: 4 series en los básicos y un ejercicio más por sesión (con tope de 6)', () => {
    const starter = buildStarterRoutine({ ...base, sessionDurationMin: 45 });
    const next = buildIntermediateRoutine({ ...base, sessionDurationMin: 45 });
    expect(next.days[0].exercises).toHaveLength(starter.days[0].exercises.length + 1);
    expect(next.days[0].exercises[0].sets).toBe(4);
    expect(buildIntermediateRoutine({ ...base, sessionDurationMin: 60 }).days[0].exercises).toHaveLength(6);
  });

  it('se llama «Plan intermedio» y explica cómo progresar', () => {
    const next = buildIntermediateRoutine(base);
    expect(next.name).toBe('Plan intermedio (hipertrofia)');
    expect(next.days[0].explanation).toContain('Plan intermedio');
    expect(next.days[0].explanation).not.toContain('Plan de inicio');
  });

  it('con obesidad sigue usando variantes de bajo impacto', () => {
    const next = buildIntermediateRoutine({ ...base, equipment: 'casa', heightCm: 165, weightKg: 110 });
    expect(names(next)).not.toContain('Sentadilla búlgara');
    expect(names(next)).not.toContain('Jumping jacks');
  });
});

describe('inferStarterInput', () => {
  const cases: Partial<StarterPlanInput>[] = [
    {},
    { equipment: 'casa', focus: 'pierna_gluteo', sessionDurationMin: 30 },
    { equipment: 'pesas', focus: 'tren_superior', days: 4, goal: 'fuerza' },
    { equipment: 'gym', focus: 'pierna_gluteo', days: 5, goal: 'resistencia', sessionDurationMin: 60 },
    { equipment: 'casa', focus: 'equilibrado', days: 2, sessionDurationMin: 60 },
  ];

  it.each(cases)('recupera las respuestas del plan de inicio guardado %o', (overrides) => {
    const input = { ...base, ...overrides };
    const saved = buildStarterRoutine(input);

    expect(inferStarterInput(saved)).toEqual({
      goal: input.goal,
      days: input.days,
      equipment: input.equipment,
      focus: input.focus,
      sessionDurationMin: input.sessionDurationMin,
    });
  });

  it('con una rutina editada a mano usa valores razonables', () => {
    expect(
      inferStarterInput({
        name: 'Lo mío',
        days: [{ dayName: 'Lunes', exercises: [{ name: 'Algo raro' }] }],
      })
    ).toEqual({ goal: 'hipertrofia', days: 1, equipment: 'casa', focus: 'equilibrado', sessionDurationMin: 30 });
  });
});
