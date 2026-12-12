import { Request, Response } from 'express';
import { sendError, sendSuccess } from '../utils/apiResponse';
import { chatBotRequestSchema } from '../validators/chatBotValidators';
import { generateChatBotReply } from '../services/chatBotService';

export const postChatBot = async (req: Request, res: Response) => {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');

  const parsed = chatBotRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    const msg = parsed.error.issues[0]?.message ?? 'Prompt inválido';
    return sendError(res, 400, msg);
  }

  try {
    const content = await generateChatBotReply({ userId, ...parsed.data });
    return sendSuccess(res, 200, 'Respuesta generada', { content });
  } catch (error) {
    console.error('[ChatBot] Error al generar respuesta:', error);
    return sendError(res, 500, 'Error al procesar chatbot');
  }
};
