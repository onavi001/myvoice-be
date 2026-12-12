import { describe, expect, it } from 'vitest';
import { buildSessionExercisePlan, computeBmi, getBmiCategory, type SessionPlanInput } from './routineExercisePlan';

const base: SessionPlanInput = {
  sessionDurationMin: 60,
  goal: 'hipertrofia',
  level: 'intermedio',
  equipment: 'gym',
  heightCm: 175,
  weightKg: 70,
  biologicalSex: 'masculino',
};

describe('computeBmi / getBmiCategory', () => {
  it('calcula el IMC con un decimal', () => {
    expect(computeBmi(175, 70)).toBe(22.9);
    expect(computeBmi(160, 90)).toBe(35.2);
  });

  it.each([
    [18.4, 'bajo_peso'],
    [18.5, 'normal'],
    [24.9, 'normal'],
    [25, 'sobrepeso'],
    [29.9, 'sobrepeso'],
    [30, 'obesidad'],
  ] as const)('IMC %f → %s', (bmi, category) => {
    expect(getBmiCategory(bmi)).toBe(category);
  });
});

describe('buildSessionExercisePlan', () => {
  it('caso típico: 60 min de hipertrofia intermedio en gym', () => {
    const plan = buildSessionExercisePlan(base);
    expect(plan.exercisesPerDay).toBe(5);
    expect(plan.bmiCategory).toBe('normal');
    expect(plan.planRationale).toContain('5 ejercicios por día');
  });

  it('nunca supera el máximo que cabe en la duración de la sesión', () => {
    expect(buildSessionExercisePlan({ ...base, sessionDurationMin: 30, goal: 'resistencia' }).exercisesPerDay).toBe(3);
    expect(buildSessionExercisePlan({ ...base, sessionDurationMin: 180, goal: 'resistencia' }).exercisesPerDay).toBe(8);
  });

  it('limita fuerza según el nivel', () => {
    const long = { ...base, sessionDurationMin: 120, goal: 'fuerza' as const };
    expect(buildSessionExercisePlan({ ...long, level: 'principiante' }).exercisesPerDay).toBe(4);
    expect(buildSessionExercisePlan({ ...long, level: 'intermedio' }).exercisesPerDay).toBe(5);
    expect(buildSessionExercisePlan({ ...long, level: 'avanzado' }).exercisesPerDay).toBeLessThanOrEqual(6);
  });

  it('principiantes tienen tope según la duración', () => {
    expect(buildSessionExercisePlan({ ...base, level: 'principiante', sessionDurationMin: 45 }).exercisesPerDay).toBe(
      3
    );
    expect(
      buildSessionExercisePlan({ ...base, level: 'principiante', sessionDurationMin: 120 }).exercisesPerDay
    ).toBeLessThanOrEqual(5);
  });

  it('un IMC alto da más minutos por ejercicio', () => {
    const normal = buildSessionExercisePlan(base);
    const obesidad = buildSessionExercisePlan({ ...base, weightKg: 110 });
    expect(obesidad.bmiCategory).toBe('obesidad');
    expect(obesidad.minutesPerExercise).toBeGreaterThan(normal.minutesPerExercise);
  });

  it('siempre devuelve al menos 2 ejercicios', () => {
    for (const goal of ['fuerza', 'hipertrofia', 'resistencia'] as const) {
      for (const level of ['principiante', 'intermedio', 'avanzado'] as const) {
        const plan = buildSessionExercisePlan({ ...base, goal, level, sessionDurationMin: 20, weightKg: 120 });
        expect(plan.exercisesPerDay).toBeGreaterThanOrEqual(2);
      }
    }
  });
});
