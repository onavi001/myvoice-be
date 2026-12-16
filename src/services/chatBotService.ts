import mongoose from 'mongoose';
import Progress from '../models/Progress';
import Routine from '../models/Routine';
import { requestGroqText } from './groqService';

export const MAX_PROMPT_LENGTH = 500;
const MAX_HISTORY_ITEMS = 3;
/**
 * El historial lo manda la app y solo se valida el tipo: sin recortar, cada mensaje podría ocupar todo el cuerpo de la
 * petición (10 MB) y se enviaría entero a la IA. Las preguntas tienen el mismo límite que una nueva; las respuestas,
 * margen de sobra para una respuesta normal del coach.
 */
export const MAX_HISTORY_RESPONSE_LENGTH = 4000;
const FALLBACK_REPLY = 'No pude generar una respuesta en este momento. Intenta de nuevo en unos segundos.';

type ChatHistoryItem = {
  query: string;
  response: string;
};

const CHATBOT_SYSTEM_INSTRUCTION =
  'Eres MyVoice AI, un coach de entrenamiento y salud. Responde siempre en espanol, con tono cercano, claro y practico. ' +
  'Usa este formato exacto: ' +
  '1) "Respuesta corta" (1-2 frases). ' +
  '2) "Puntos clave" en 3-5 bullets cortos y accionables. ' +
  '3) "Plan de accion (3 pasos)" con tres pasos numerados para aplicar hoy. ' +
  'Por defecto enfoca la respuesta en el dia actual de la rutina activa. ' +
  'Solo habla de otros dias o de toda la rutina si el usuario lo pide de forma explicita. ' +
  'Si el usuario pregunta sobre tecnica, incluye una correccion comun a evitar. ' +
  'Si detectas posible lesion o dolor intenso, recomienda pausar y consultar a un profesional de salud. ' +
  'No inventes datos medicos ni diagnosticos.';

const normalizeHistory = (history: unknown): ChatHistoryItem[] => {
  if (!Array.isArray(history)) return [];

  return history
    .filter(
      (item) =>
        item &&
        typeof item === 'object' &&
        typeof (item as ChatHistoryItem).query === 'string' &&
        typeof (item as ChatHistoryItem).response === 'string'
    )
    .slice(-MAX_HISTORY_ITEMS)
    .map((item) => ({
      query: item.query.slice(0, MAX_PROMPT_LENGTH),
      response: item.response.slice(0, MAX_HISTORY_RESPONSE_LENGTH),
    }));
};

const DAY_MS = 86_400_000;
/** Desfases horarios reales: de UTC+14 (-840) a UTC-12 (720), en minutos como `Date.getTimezoneOffset()`. */
const isTimezoneOffset = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= -840 && value <= 720;

/**
 * Inicio y fin del día del usuario, y su día de la semana (0 domingo). `timezoneOffset` es el
 * `getTimezoneOffset()` de la app; sin uno válido se usa el del servidor (UTC en Vercel), como antes.
 */
export const userDayBounds = (timezoneOffset: unknown, now = new Date()) => {
  const offsetMs = (isTimezoneOffset(timezoneOffset) ? timezoneOffset : now.getTimezoneOffset()) * 60_000;
  // Sus campos UTC son la fecha y hora que ve el usuario.
  const local = new Date(now.getTime() - offsetMs);
  const startMs = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) + offsetMs;
  return { start: new Date(startMs), end: new Date(startMs + DAY_MS - 1), weekday: local.getUTCDay() };
};

const formatRoutineContext = async (routineId: string, userId: string, timezoneOffset: unknown): Promise<string> => {
  const routine = await Routine.findOne({
    _id: routineId,
    $or: [{ userId }, { couchId: userId }],
  })
    .populate({
      path: 'days',
      select: 'dayName musclesWorked exercises',
      populate: {
        path: 'exercises',
        select: 'name muscleGroup sets reps repsUnit rest completed',
      },
    })
    .lean();

  if (!routine) return 'Sin rutina activa encontrada para este usuario.';

  const days = Array.isArray(routine.days) ? routine.days : [];
  const daySummaries = days.map((day, dayIndex) => {
    const safeDay = day as {
      dayName?: string;
      musclesWorked?: string[];
      exercises?: Array<{
        name?: string;
        muscleGroup?: string[];
        sets?: number;
        reps?: number;
        repsUnit?: string;
        rest?: string;
        completed?: boolean;
      }>;
    };

    const dayName = safeDay.dayName || `Dia ${dayIndex + 1}`;
    const musclesWorked = (safeDay.musclesWorked || []).join(', ') || 'No especificado';
    const exercises = (safeDay.exercises || []).slice(0, 6);
    const exerciseSummary =
      exercises.length > 0
        ? exercises
            .map((exercise) => {
              const name = exercise.name || 'Ejercicio sin nombre';
              const muscleGroup = (exercise.muscleGroup || []).join('/') || 'sin grupo';
              const sets = exercise.sets ?? 0;
              const reps = exercise.reps ?? 0;
              const repsUnit = exercise.repsUnit || 'count';
              const rest = exercise.rest || 'sin descanso';
              const status = exercise.completed ? 'completado' : 'pendiente';
              return `${name} (${muscleGroup}) ${sets}x${reps} ${repsUnit}, descanso ${rest}, ${status}`;
            })
            .join('; ')
        : 'Sin ejercicios';

    return `${dayName}: Musculos ${musclesWorked}. Ejercicios: ${exerciseSummary}.`;
  });

  const { start, end, weekday } = userDayBounds(timezoneOffset);
  const todayProgress = await Progress.find({
    userId,
    routineId,
    date: { $gte: start, $lte: end },
  })
    .select('dayId dayName')
    .lean();

  const todayCounts = new Map<string, { dayName: string; count: number }>();
  for (const entry of todayProgress) {
    const dayId = String(entry.dayId);
    const current = todayCounts.get(dayId);
    if (current) {
      current.count += 1;
    } else {
      todayCounts.set(dayId, { dayName: entry.dayName, count: 1 });
    }
  }

  let currentDayContext = '';
  let currentDayName = '';
  let currentDaySummary = '';
  if (todayCounts.size > 0) {
    const mostActiveDay = Array.from(todayCounts.values()).sort((a, b) => b.count - a.count)[0];
    currentDayName = mostActiveDay.dayName;
    currentDayContext = `Dia actual detectado por progreso de hoy: ${currentDayName}.`;
  } else if (days.length > 0) {
    const mappedIndex = (weekday + 6) % 7; // lunes = 0
    const dayPosition = mappedIndex % days.length;
    const fallbackDay = days[dayPosition] as { dayName?: string };
    currentDayName = fallbackDay.dayName || `Dia ${dayPosition + 1}`;
    currentDayContext = `Dia actual sugerido por calendario: ${currentDayName}.`;
  } else {
    currentDayContext = 'No fue posible determinar el dia actual porque la rutina no tiene dias.';
  }

  if (currentDayName) {
    const matchedSummary = daySummaries.find((summary) => summary.startsWith(`${currentDayName}:`));
    if (matchedSummary) {
      currentDaySummary = matchedSummary;
    }
  }

  return (
    `Rutina activa: ${routine.name}. ${currentDayContext} ` +
    `Resumen del dia actual: ${currentDaySummary || 'No hay detalle del dia actual.'} ` +
    `Contexto extra (usar solo si el usuario lo pide): ${daySummaries.join(' ')}`
  );
};

const formatHistoryContext = (history: ChatHistoryItem[]): string =>
  history.length > 0
    ? history
        .map(
          (item, index) =>
            `Contexto ${index + 1} - Usuario: ${item.query}\nContexto ${index + 1} - AI: ${item.response}`
        )
        .join('\n')
    : 'Sin historial reciente.';

type ChatBotReplyInput = {
  userId: string;
  prompt: string;
  selectedRoutineId?: unknown;
  chatHistory?: unknown;
  /** `getTimezoneOffset()` de la app; se ignora si no es válido. */
  timezoneOffset?: unknown;
};

/** Genera la respuesta del coach IA usando la rutina activa y el historial reciente como contexto. */
export const generateChatBotReply = async ({
  userId,
  prompt,
  selectedRoutineId,
  chatHistory,
  timezoneOffset,
}: ChatBotReplyInput): Promise<string> => {
  const historyContext = formatHistoryContext(normalizeHistory(chatHistory));

  const routineContext =
    typeof selectedRoutineId === 'string' && mongoose.Types.ObjectId.isValid(selectedRoutineId)
      ? await formatRoutineContext(selectedRoutineId, userId, timezoneOffset)
      : 'Sin rutina activa seleccionada.';

  const composedPrompt =
    `Pregunta del usuario: ${prompt}\n\n` +
    `Historial reciente:\n${historyContext}\n\n` +
    `Contexto de rutina:\n${routineContext}`;

  const groqContent = await requestGroqText(composedPrompt, CHATBOT_SYSTEM_INSTRUCTION);
  return groqContent?.trim() || FALLBACK_REPLY;
};
