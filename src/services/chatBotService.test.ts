import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./groqService', () => ({ requestGroqText: vi.fn() }));
const { requestGroqText } = await import('./groqService');
const { generateChatBotReply, MAX_HISTORY_RESPONSE_LENGTH, MAX_PROMPT_LENGTH } = await import('./chatBotService');

const sentPrompt = () => vi.mocked(requestGroqText).mock.calls[0][0];

describe('generateChatBotReply', () => {
  beforeEach(() => {
    vi.mocked(requestGroqText).mockReset();
    vi.mocked(requestGroqText).mockResolvedValue('Respuesta');
  });

  it('recorta el historial que envía la app: no puede inflar la petición a la IA', async () => {
    const huge = 'x'.repeat(1_000_000);
    const reply = await generateChatBotReply({
      userId: '000000000000000000000001',
      prompt: '¿Qué hago hoy?',
      chatHistory: [
        { query: 'vieja', response: 'vieja' },
        { query: huge, response: huge },
        { query: 'q2', response: 'r2' },
        { query: 'q3', response: huge },
      ],
    });

    expect(reply).toBe('Respuesta');
    const prompt = sentPrompt();
    expect(prompt.length).toBeLessThan(3 * (MAX_PROMPT_LENGTH + MAX_HISTORY_RESPONSE_LENGTH) + 1_000);
    expect(prompt).not.toContain('vieja');
    expect(prompt).toContain('Usuario: q2\nContexto 2 - AI: r2');
    expect(prompt).toContain(`Contexto 1 - Usuario: ${'x'.repeat(MAX_PROMPT_LENGTH)}\n`);
    expect(prompt).toContain(`Contexto 3 - AI: ${'x'.repeat(MAX_HISTORY_RESPONSE_LENGTH)}\n`);
  });

  it('si todos los modelos de Groq fallan responde con un aviso amable en vez de un error', async () => {
    vi.mocked(requestGroqText).mockRejectedValue(new Error('Groq request failed with status 429'));
    const reply = await generateChatBotReply({ userId: '000000000000000000000001', prompt: 'Hola', chatHistory: [] });
    expect(reply).toMatch(/mucha gente/);
  });

  it('mantiene completo un historial normal', async () => {
    const response = 'Plan de acción: '.padEnd(1_500, 'a');
    await generateChatBotReply({
      userId: '000000000000000000000001',
      prompt: 'Hola',
      chatHistory: [{ query: 'Pregunta', response }],
    });
    expect(sentPrompt()).toContain(`Contexto 1 - Usuario: Pregunta\nContexto 1 - AI: ${response}\n`);
  });
});
