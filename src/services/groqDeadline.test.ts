// Las llamadas a Groq respetan un plazo total: Vercel corta la función a los 60 s.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../config')>()),
  GROQ_API_KEY: 'test-key',
}));
const { requestGroqJson, requestGroqJsonWithVision } = await import('./groqService');

let calls = 0;

beforeEach(() => {
  calls = 0;
  // Groq que nunca responde: solo termina cuando se aborta la petición.
  vi.spyOn(globalThis, 'fetch').mockImplementation(
    (_input, init) =>
      new Promise((_resolve, reject) => {
        calls += 1;
        init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      })
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('plazo total de Groq', () => {
  it('visión deja de probar modelos e intentos al llegar al plazo', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const started = Date.now();

    const content = await requestGroqJsonWithVision('rutina', ['data:image/png;base64,AAAA'], Date.now() + 1300);

    expect(content).toBeNull();
    expect(Date.now() - started).toBeLessThan(3000);
    expect(calls).toBe(1);
  });

  it('sin tiempo suficiente no llama a Groq', async () => {
    expect(await requestGroqJson('rutina', Date.now() + 500)).toBeNull();
    expect(await requestGroqJsonWithVision('rutina', ['data:image/png;base64,AAAA'], Date.now() + 500)).toBeNull();
    expect(calls).toBe(0);
  });

  it('texto no empieza otro intento pasado el plazo', async () => {
    const started = Date.now();

    await expect(requestGroqJson('rutina', Date.now() + 1300)).rejects.toThrow();

    expect(Date.now() - started).toBeLessThan(3000);
    expect(calls).toBe(1);
  });
});
