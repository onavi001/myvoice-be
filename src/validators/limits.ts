import { z } from 'zod';

/**
 * Tamaños máximos de lo que escribe el usuario. Sin ellos una sola petición podía guardar megas de texto (el body
 * admite hasta 10 MB) y unas pocas cuentas podían llenar la base de datos. Son holgados: lo que la app y la IA
 * generan queda muy por debajo.
 */
export const LIMITS = {
  /** Nombres de rutina, día y ejercicio (también los que se copian al progreso). */
  name: 200,
  /** Elementos cortos: músculos, calentamiento, descanso, circuito. */
  short: 200,
  /** Cada consejo de un ejercicio. */
  tip: 500,
  /** Notas y explicaciones. */
  long: 4000,
  /** Elementos de cada lista (músculos, consejos, calentamiento, objetivos). */
  listItems: 30,
} as const;

/** Texto con un máximo y un mensaje que dice qué campo se pasó. */
export const limitedText = (label: string, max: number) => z.string().max(max, `${label}: máximo ${max} caracteres`);

/** Lista de textos con máximo de elementos y de caracteres por elemento. */
export const limitedList = (label: string, itemMax: number = LIMITS.short) =>
  z.array(limitedText(label, itemMax)).max(LIMITS.listItems, `${label}: máximo ${LIMITS.listItems} elementos`);

/** El mensaje del primer límite superado, para mostrarlo en lugar del genérico "datos inválidos". */
export const limitIssueMessage = (issues: z.core.$ZodIssue[]): string | undefined =>
  issues.find((issue) => issue.code === 'too_big')?.message;
