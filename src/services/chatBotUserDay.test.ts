// El "hoy" del AI Coach es el día del usuario, no el del servidor (UTC en Vercel).
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import Day from '../models/Day';
import Progress from '../models/Progress';
import Routine from '../models/Routine';
import '../models/Exercise';

vi.mock('./groqService', () => ({ requestGroqText: vi.fn() }));
const { requestGroqText } = await import('./groqService');
const { generateChatBotReply } = await import('./chatBotService');
const { localDayBounds, parseTimezoneOffset } = await import('../utils/userDay');
const { chatBotRequestSchema } = await import('../validators/chatBotValidators');

const MEXICO = 360; // getTimezoneOffset() en Ciudad de México (UTC-6)
const MADRID = -60; // UTC+1

describe('localDayBounds', () => {
  it('calcula el día local del usuario a partir de su desfase', () => {
    // 01:30 UTC del 16 = 19:30 del 15 en México y 02:30 del 16 en Madrid.
    const now = new Date('2026-12-16T01:30:00Z');
    expect(localDayBounds(now, MEXICO)).toEqual({
      start: new Date('2026-12-15T06:00:00Z'),
      end: new Date('2026-12-16T05:59:59.999Z'),
      weekday: 2, // martes 15
    });
    expect(localDayBounds(now, MADRID)).toEqual({
      start: new Date('2026-12-15T23:00:00Z'),
      end: new Date('2026-12-16T22:59:59.999Z'),
      weekday: 3, // miércoles 16
    });
    expect(localDayBounds(now, 0).start).toEqual(new Date('2026-12-16T00:00:00Z'));
    // Extremos reales: UTC-12 y UTC+14.
    expect(localDayBounds(now, 720).start).toEqual(new Date('2026-12-15T12:00:00Z'));
    expect(localDayBounds(now, -840).start).toEqual(new Date('2026-12-15T10:00:00Z'));
  });

  it('sin un desfase válido usa el día del servidor', () => {
    const now = new Date('2026-12-16T01:30:00Z');
    const server = localDayBounds(now, now.getTimezoneOffset());
    expect(localDayBounds(now)).toEqual(server);
    for (const invalid of [undefined, null, 'abc', 1.5, 721, -841, Number.NaN]) {
      expect(localDayBounds(now, parseTimezoneOffset(invalid)), String(invalid)).toEqual(server);
    }
  });
});

describe('POST /api/chatBot · cuerpo', () => {
  it('conserva el desfase horario que envía la app', () => {
    expect(chatBotRequestSchema.parse({ prompt: 'Hola', timezoneOffset: MEXICO })).toMatchObject({
      timezoneOffset: MEXICO,
    });
  });
});

describe('generateChatBotReply · día actual', () => {
  let mongo: MongoMemoryServer;
  const userId = new mongoose.Types.ObjectId();

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    await mongoose.connect(mongo.getUri());
  });
  afterAll(async () => {
    await mongoose.disconnect();
    await mongo.stop();
  });
  beforeEach(async () => {
    await mongoose.connection.db!.dropDatabase();
    vi.mocked(requestGroqText).mockReset();
    vi.mocked(requestGroqText).mockResolvedValue('Respuesta');
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const setup = async () => {
    const days = await Day.create([
      { dayName: 'Pierna', musclesWorked: [], exercises: [] },
      { dayName: 'Empuje', musclesWorked: [], exercises: [] },
    ]);
    const routine = await Routine.create({ userId, name: 'Fuerza', days: days.map((d) => d._id) });
    return { routine, days };
  };

  const ask = async (routineId: string, timezoneOffset?: number) => {
    await generateChatBotReply({
      userId: userId.toString(),
      prompt: '¿Qué hago hoy?',
      selectedRoutineId: routineId,
      timezoneOffset,
    });
    return vi.mocked(requestGroqText).mock.calls.at(-1)![0];
  };

  it('reconoce lo que el usuario entrenó hoy por la tarde aunque en UTC ya sea mañana', async () => {
    const { routine, days } = await setup();
    // Entrenó Empuje a las 17:00 de México del martes 15 (23:00 UTC del 15) y pregunta a las 19:30 (01:30 UTC del 16).
    await Progress.create({
      userId,
      routineId: routine._id,
      routineName: 'Fuerza',
      dayId: days[1]._id,
      dayName: 'Empuje',
      exerciseId: new mongoose.Types.ObjectId(),
      exerciseName: 'Press',
      sets: 3,
      reps: 10,
      date: new Date('2026-12-15T23:00:00Z'),
    });
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-16T01:30:00Z'));

    expect(await ask(routine.id, MEXICO)).toContain('Día actual detectado por progreso de hoy: Empuje.');
  });

  it('sin progreso de hoy sugiere el día de la semana del usuario', async () => {
    const { routine } = await setup();
    vi.useFakeTimers({ toFake: ['Date'] });
    // Lunes 14 a las 20:00 en México (martes 15 en UTC): lunes = primer día de la rutina.
    vi.setSystemTime(new Date('2026-12-15T02:00:00Z'));

    expect(await ask(routine.id, MEXICO)).toContain('Día actual sugerido por calendario: Pierna.');
    // Para alguien en Madrid ya es martes: segundo día.
    expect(await ask(routine.id, MADRID)).toContain('Día actual sugerido por calendario: Empuje.');
  });
});
