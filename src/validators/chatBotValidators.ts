import { z } from 'zod';
import { MAX_PROMPT_LENGTH } from '../services/chatBotService';

export const chatBotRequestSchema = z.object({
  prompt: z
    .string({ error: 'Prompt inválido' })
    .trim()
    .min(1, 'Prompt inválido')
    .max(MAX_PROMPT_LENGTH, `Prompt demasiado largo (máximo ${MAX_PROMPT_LENGTH} caracteres)`),
  // Se validan con tolerancia en el service: valores inválidos se ignoran en lugar de rechazar.
  selectedRoutineId: z.unknown().optional(),
  chatHistory: z.unknown().optional(),
  timezoneOffset: z.unknown().optional(),
});

export type ChatBotRequestInput = z.infer<typeof chatBotRequestSchema>;
