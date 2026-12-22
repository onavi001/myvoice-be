// Convierte la respuesta JSON de la IA en días y ejercicios válidos, con valores por defecto seguros.
import mongoose from 'mongoose';
import { LIMITS } from '../validators/limits';
import { fixRoutineAccents } from '../utils/spanishAccents';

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
  return groqResult.days.slice(0, LIMITS.days).map((day, index) => normalizeGeneratedDay(day, index));
}

// La IA no siempre respeta el formato: puede mandar números con decimales o negativos, números como texto,
// listas con valores que no son texto o elementos null. Todo lo que sale de aquí se guarda después con los
// validadores de rutinas y ejercicios, así que tiene que cumplirlos.
const MAX_SETS = LIMITS.sets;
const MAX_REPS = LIMITS.reps;

function toNumber(value: unknown): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.trim() !== '') return Number(value);
  return Number.NaN;
}

function toCount(value: unknown, fallback: number, max: number): number {
  const count = Math.round(toNumber(value));
  return Number.isFinite(count) && count >= 1 && count <= max ? count : fallback;
}

function toText(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

/** Texto recortado al máximo que aceptan los validadores: lo que genera la IA tiene que poder guardarse. */
function toLimitedText(value: unknown, max: number): string {
  return toText(value).slice(0, max);
}

function toTextList(value: unknown, itemMax: number = LIMITS.short): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => toLimitedText(item, itemMax))
    .filter(Boolean)
    .slice(0, LIMITS.listItems);
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/** Isométricos que se cuentan en segundos aunque la IA los mande en repeticiones. */
const TIMED_EXERCISE = /(?<![\p{L}])(plancha|isom[eé]tric[oa]s?|wall sit|hollow hold)(?![\p{L}])/iu;
const isTimedExerciseName = (name: string) => TIMED_EXERCISE.test(name);

/** Campos de un ejercicio generado por la IA, listos para guardarse. Un texto suelto se toma como el nombre. */
export function normalizeAiExerciseFields(raw: unknown, fallbackName: string) {
  const exercise = typeof raw === 'string' ? { name: raw } : asRecord(raw);
  const weight = toNumber(exercise.weight);
  return {
    name: fixRoutineAccents(toLimitedText(exercise.name, LIMITS.name)) || fallbackName,
    muscleGroup: toTextList(exercise.muscleGroup).map(fixRoutineAccents),
    sets: toCount(exercise.sets, 3, MAX_SETS),
    reps: toCount(exercise.reps, 10, MAX_REPS),
    repsUnit:
      exercise.repsUnit === 'seconds' || isTimedExerciseName(toLimitedText(exercise.name, LIMITS.name))
        ? ('seconds' as const)
        : ('count' as const),
    weightUnit: exercise.weightUnit === 'lb' ? ('lb' as const) : ('kg' as const),
    weight: Number.isFinite(weight) && weight >= 0 && weight <= LIMITS.weight ? weight : 0,
    rest: toLimitedText(exercise.rest, LIMITS.short) || '60',
    tips: toTextList(exercise.tips, LIMITS.tip),
    notes: toLimitedText(exercise.notes, LIMITS.long),
    circuitId: toLimitedText(exercise.circuitId, LIMITS.short),
  };
}

export function normalizeGeneratedDay(rawDay: GeneratedDay, dayIndex: number) {
  const day = asRecord(rawDay);
  const exercises = Array.isArray(day.exercises)
    ? day.exercises.filter((e) => e !== null && e !== undefined).slice(0, LIMITS.exercisesPerDay)
    : [];
  return {
    _id: new mongoose.Types.ObjectId().toString(),
    dayName: fixRoutineAccents(toLimitedText(day.dayName, LIMITS.name)) || `Día ${dayIndex + 1}`,
    explanation: toLimitedText(day.explanation, LIMITS.long),
    warmupOptions: toTextList(day.warmupOptions),
    musclesWorked: toTextList(day.musclesWorked).map(fixRoutineAccents),
    exercises: exercises.map((exercise, exerciseIndex) => ({
      _id: new mongoose.Types.ObjectId().toString(),
      ...normalizeAiExerciseFields(exercise, `Ejercicio ${exerciseIndex + 1}`),
      completed: false,
      videos: [],
    })),
  };
}

export type NormalizedDay = ReturnType<typeof normalizeGeneratedDay>;
