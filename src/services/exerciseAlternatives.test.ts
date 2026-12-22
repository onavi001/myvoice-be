import { describe, expect, it } from 'vitest';
import { buildFallbackAlternatives, parseAlternativesJson } from './exerciseService';
import { updateExerciseSchema } from '../validators/routineValidators';

describe('parseAlternativesJson', () => {
  it('devuelve alternativas que se pueden guardar aunque la IA mande valores raros', () => {
    const content = JSON.stringify({
      alternatives: [
        null,
        { name: 'Prensa', sets: 2.5, reps: '15', weight: -10, rest: 45, tips: ['Baja lento', 2], muscleGroup: [1] },
        { name: 'Zancada', sets: '4', reps: 0, weight: 'mucho', tips: 'no es lista', muscleGroup: 'Piernas' },
      ],
    });

    const alternatives = parseAlternativesJson(content);

    expect(alternatives.map((a) => a.name)).toEqual(['Prensa', 'Zancada']);
    for (const alt of alternatives) {
      const parsed = updateExerciseSchema.safeParse(alt);
      expect(parsed.success ? [] : parsed.error.issues).toEqual([]);
    }
    expect(alternatives[0]).toMatchObject({ sets: 3, reps: 15, weight: 0, rest: '45', tips: ['Baja lento', '2'] });
    expect(alternatives[1]).toMatchObject({ sets: 4, reps: 10, weight: 0, tips: [], muscleGroup: [] });
  });
});

describe('buildFallbackAlternatives', () => {
  it('encuentra alternativas del músculo con o sin tilde (rutinas guardadas antes de las tildes)', () => {
    const base = { name: 'Hip thrust', sets: 3, reps: 10 };
    const old = buildFallbackAlternatives({ ...base, name: 'Otro', muscleGroup: ['Gluteos'] }, []);
    const current = buildFallbackAlternatives({ ...base, name: 'Otro', muscleGroup: ['Glúteos'] }, []);
    expect(old.map((a) => a.name)).toContain('Hip thrust');
    expect(current.map((a) => a.name)).toEqual(old.map((a) => a.name));
  });
});
