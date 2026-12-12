// Convierte la respuesta JSON de la IA en días y ejercicios válidos, con valores por defecto seguros.
import mongoose from 'mongoose';

export type GeneratedExercise = {
  name: string;
  muscleGroup: string[];
  sets: number;
  reps: number;
  repsUnit: 'count' | 'seconds';
  weightUnit: 'kg' | 'lb';
  weight: number;
  rest: string;
  tips: string[];
  notes?: string;
  circuitId?: string;
};

export type GeneratedDay = {
  dayName: string;
  explanation: string;
  warmupOptions: string[];
  musclesWorked: string[];
  exercises: GeneratedExercise[];
};

export function parseGroqJSONContent(content: string): { name?: string; days?: GeneratedDay[] } | null {
  const cleaned = content
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();

  const tryParse = (raw: string) => {
    try {
      return JSON.parse(raw) as { name?: string; days?: GeneratedDay[] };
    } catch {
      return null;
    }
  };

  const direct = tryParse(cleaned);
  if (direct?.days && Array.isArray(direct.days)) return direct;

  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start !== -1 && end > start) {
    const sliced = tryParse(cleaned.slice(start, end + 1));
    if (sliced?.days && Array.isArray(sliced.days)) return sliced;
  }

  return null;
}

export function daysFromGroqContent(content: string | null): Array<ReturnType<typeof normalizeGeneratedDay>> {
  if (!content) return [];
  const groqResult = parseGroqJSONContent(content);
  if (!groqResult?.days || !Array.isArray(groqResult.days) || groqResult.days.length === 0) {
    return [];
  }
  return groqResult.days.map((day, index) => normalizeGeneratedDay(day, index));
}

export function normalizeGeneratedDay(day: GeneratedDay, dayIndex: number) {
  const exercises = Array.isArray(day.exercises) ? day.exercises : [];
  return {
    _id: new mongoose.Types.ObjectId().toString(),
    dayName: day.dayName?.trim() || `Dia ${dayIndex + 1}`,
    explanation: day.explanation?.trim() || '',
    warmupOptions: Array.isArray(day.warmupOptions) ? day.warmupOptions.filter(Boolean) : [],
    musclesWorked: Array.isArray(day.musclesWorked) ? day.musclesWorked.filter(Boolean) : [],
    exercises: exercises.map((exercise, exerciseIndex) => ({
      _id: new mongoose.Types.ObjectId().toString(),
      name: exercise.name?.trim() || `Ejercicio ${exerciseIndex + 1}`,
      muscleGroup: Array.isArray(exercise.muscleGroup) ? exercise.muscleGroup.filter(Boolean) : [],
      sets: Number.isFinite(exercise.sets) && exercise.sets > 0 ? exercise.sets : 3,
      reps: Number.isFinite(exercise.reps) && exercise.reps > 0 ? exercise.reps : 10,
      repsUnit: exercise.repsUnit === 'seconds' ? 'seconds' : 'count',
      weightUnit: exercise.weightUnit === 'lb' ? 'lb' : 'kg',
      weight: Number.isFinite(exercise.weight) ? exercise.weight : 0,
      rest: exercise.rest?.toString() || '60',
      tips: Array.isArray(exercise.tips) ? exercise.tips.filter(Boolean) : [],
      completed: false,
      videos: [],
      notes: exercise.notes || '',
      circuitId: exercise.circuitId || '',
    })),
  };
}

export type NormalizedDay = ReturnType<typeof normalizeGeneratedDay>;
