// Generación e importación de rutinas con IA. Los detalles viven en routineAiParsing, routineAiPrompts y routineAiFallback.
import mongoose from 'mongoose';
import { GROQ_API_KEY, ROUTINE_IMPORT_BUDGET_MS } from '../config';
import { requestGroqJson, requestGroqJsonWithVision } from './groqService';
import {
  buildSessionExercisePlan,
  type BiologicalSex,
  type RoutineEquipment,
  type RoutineGoal,
  type RoutineLevel,
} from './routineExercisePlan';
import { EXERCISE_POOL } from './routineExercisePool';
import {
  type GeneratedExercise,
  parseGroqJSONContent,
  daysFromGroqContent,
  normalizeGeneratedDay,
} from './routineAiParsing';
import { getGoalScheme, pickExercisesForDay, completeGeneratedDays } from './routineAiFallback';
import { buildRoutineGenerationPrompt, buildRoutineImportPrompt } from './routineAiPrompts';
import { LIMITS } from '../validators/limits';

export type { BiologicalSex, RoutineEquipment, RoutineGoal, RoutineLevel } from './routineExercisePlan';

export async function generateRoutineDraft(input: {
  userId: string;
  name: string;
  goal: RoutineGoal;
  level: RoutineLevel;
  days: number;
  equipment: RoutineEquipment;
  notes: string;
  biologicalSex?: BiologicalSex;
  heightCm?: number;
  weightKg?: number;
  sessionDurationMin?: number;
}) {
  const dayCount = Math.min(7, Math.max(1, Number(input.days) || 3));
  const sessionDurationMin = Math.min(180, Math.max(20, Number(input.sessionDurationMin) || 60));
  const heightCm = Math.min(230, Math.max(120, Number(input.heightCm) || 170));
  const weightKg = Math.min(250, Math.max(30, Number(input.weightKg) || 70));
  const biologicalSex: BiologicalSex = input.biologicalSex === 'femenino' ? 'femenino' : 'masculino';
  const sessionPlan = buildSessionExercisePlan({
    sessionDurationMin,
    goal: input.goal,
    level: input.level,
    equipment: input.equipment,
    heightCm,
    weightKg,
    biologicalSex,
  });
  const perDay = sessionPlan.exercisesPerDay;
  let generatedDays: Array<ReturnType<typeof normalizeGeneratedDay>> = [];

  try {
    const prompt = buildRoutineGenerationPrompt({
      name: input.name,
      goal: input.goal,
      level: input.level,
      dayCount,
      equipment: input.equipment,
      notes: input.notes,
      biologicalSex,
      heightCm,
      weightKg,
      sessionDurationMin,
      sessionPlan,
    });
    const content = await requestGroqJson(prompt);
    const groqResult = content ? parseGroqJSONContent(content) : null;
    if (groqResult?.days && Array.isArray(groqResult.days) && groqResult.days.length > 0) {
      generatedDays = groqResult.days.slice(0, dayCount).map((day, index) => normalizeGeneratedDay(day, index));
      generatedDays = completeGeneratedDays(generatedDays, dayCount, perDay, {
        goal: input.goal,
        level: input.level,
        equipment: input.equipment,
        notes: input.notes,
      });
    }
  } catch {
    generatedDays = [];
  }

  if (generatedDays.length === 0) {
    const filteredPool = EXERCISE_POOL.filter((item) => item.equipment.includes(input.equipment));
    const trainingPool = filteredPool.length > 0 ? filteredPool : EXERCISE_POOL;
    const usedNames = new Set<string>();
    for (let i = 0; i < dayCount; i += 1) {
      const exerciseTemplates = pickExercisesForDay(trainingPool, usedNames, perDay);
      for (const template of exerciseTemplates) usedNames.add(template.name);
      const exercises = exerciseTemplates.map((template, exerciseIndex) => {
        const scheme = getGoalScheme(input.goal, input.level, template);
        return {
          name: template.name,
          muscleGroup: template.muscleGroup,
          sets: scheme.sets,
          reps: scheme.reps,
          repsUnit: input.goal === 'resistencia' && template.name === 'Plancha' ? 'seconds' : 'count',
          weightUnit: scheme.weightUnit,
          weight:
            input.equipment === 'casa' ? 0 : input.level === 'avanzado' ? 25 : input.level === 'intermedio' ? 15 : 8,
          rest: scheme.rest,
          tips: template.tips,
          notes: '',
          circuitId: exerciseIndex >= 2 && input.goal === 'resistencia' ? `C${i + 1}` : '',
        } as GeneratedExercise;
      });
      const musclesWorked = Array.from(new Set(exercises.flatMap((item) => item.muscleGroup)));
      generatedDays.push(
        normalizeGeneratedDay(
          {
            dayName: `Día ${i + 1}`,
            musclesWorked,
            warmupOptions: ['Movilidad articular', 'Activación de core'],
            explanation:
              `Sesión enfocada en ${input.goal} para nivel ${input.level}. ${input.notes ? `Nota: ${input.notes}` : ''}`.trim(),
            exercises,
          },
          i
        )
      );
    }
  }

  return {
    _id: new mongoose.Types.ObjectId().toString(),
    userId: input.userId,
    name: `${input.name} (${input.goal})`,
    days: generatedDays,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

/** Error de importación pensado para el usuario: el controlador responde con su status y su mensaje. */
export class RoutineImportError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
    this.name = 'RoutineImportError';
  }
}

export async function generateRoutineFromImport(input: {
  userId: string;
  name?: string;
  notes?: string;
  extractedText?: string;
  images?: string[];
}) {
  const images = (input.images ?? []).filter((url) => typeof url === 'string' && url.startsWith('data:image/'));
  const extractedText = (input.extractedText ?? '').trim().slice(0, 50000);
  const notes = (input.notes ?? '').trim();
  const name = (input.name ?? 'Rutina importada').trim() || 'Rutina importada';

  const hasUsefulText =
    extractedText.length > 80 &&
    !extractedText.includes('PDF sin texto legible') &&
    !extractedText.includes('sin texto extraido');

  if (images.length === 0 && !hasUsefulText) {
    throw new RoutineImportError(400, 'Se requiere al menos una imagen o texto legible del documento');
  }

  if (!GROQ_API_KEY) {
    console.error('[import] Falta GROQ_API_KEY');
    throw new RoutineImportError(503, 'La importación con IA no está disponible en este momento. Inténtalo más tarde.');
  }

  const prompt = buildRoutineImportPrompt({
    name,
    notes,
    extractedText: hasUsefulText ? extractedText : '',
    imageCount: images.length,
  });

  let generatedDays: Array<ReturnType<typeof normalizeGeneratedDay>> = [];
  let detectedName = name;
  // Los tres intentos comparten el plazo: sin él podían sumar varios minutos y la app dejaba de esperar antes.
  const deadline = Date.now() + ROUTINE_IMPORT_BUDGET_MS;

  // 1) Imagenes / capturas (vision)
  if (images.length > 0) {
    try {
      const content = await requestGroqJsonWithVision(prompt, images, deadline);
      generatedDays = daysFromGroqContent(content);
      const parsed = content ? parseGroqJSONContent(content) : null;
      if (parsed?.name?.trim()) detectedName = parsed.name.trim();
      if (generatedDays.length === 0 && content) {
        console.error('[import] Vision devolvio contenido sin dias parseables:', content.slice(0, 400));
      }
    } catch (error) {
      console.error('[import] Error en vision:', error);
    }
  }

  // 2) Fallback: texto del PDF/documento
  if (generatedDays.length === 0 && hasUsefulText) {
    try {
      const textPrompt = `${prompt}

IMPORTANTE: No hay imagenes adjuntas. Usa UNICAMENTE el texto extraido del documento para reconstruir la rutina.`;
      const content = await requestGroqJson(textPrompt, deadline);
      generatedDays = daysFromGroqContent(content);
      const parsed = content ? parseGroqJSONContent(content) : null;
      if (parsed?.name?.trim()) detectedName = parsed.name.trim();
      if (generatedDays.length === 0 && content) {
        console.error('[import] Texto devolvio contenido sin dias parseables:', content.slice(0, 400));
      }
    } catch (error) {
      console.error('[import] Error en texto:', error);
    }
  }

  // 3) Imagenes + texto util: segundo intento combinando ambos en prompt de texto
  if (generatedDays.length === 0 && images.length > 0 && hasUsefulText) {
    try {
      const hybridPrompt = `${prompt}

Tambien dispones de este texto OCR/extraido del mismo material:
"""
${extractedText}
"""
Combina imagen y texto para maximizar precision.`;
      const content = await requestGroqJsonWithVision(hybridPrompt, images, deadline);
      generatedDays = daysFromGroqContent(content);
      const parsed = content ? parseGroqJSONContent(content) : null;
      if (parsed?.name?.trim()) detectedName = parsed.name.trim();
    } catch (error) {
      console.error('[import] Error en hibrido vision+texto:', error);
    }
  }

  if (generatedDays.length === 0) {
    throw new RoutineImportError(
      422,
      images.length > 0 && !hasUsefulText
        ? 'No se pudo leer la rutina en las imagenes. Prueba capturas mas nitidas o un PDF con texto seleccionable.'
        : 'No se pudo interpretar la rutina del archivo. Prueba con fotos mas claras o otro documento.'
    );
  }

  return {
    _id: new mongoose.Types.ObjectId().toString(),
    userId: input.userId,
    name: detectedName.slice(0, LIMITS.name) || 'Rutina importada',
    days: generatedDays,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}
