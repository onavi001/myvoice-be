// Groq retira modelos sin aviso: cada tipo de llamada prueba una lista de modelos en orden.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../config')>()),
  GROQ_API_KEY: 'test-key',
}));

type Body = { model: string };
let requested: string[] = [];
let answer: (model: string) => Response;

const ok = (content: string) => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
const gone = () =>
  new Response(JSON.stringify({ error: { message: 'The model does not exist', code: 'model_not_found' } }), {
    status: 404,
  });

beforeEach(() => {
  requested = [];
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    const { model } = JSON.parse(String(init?.body)) as Body;
    requested.push(model);
    return answer(model);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.resetModules();
});

const load = () => import('./groqService');

describe('modelos de Groq', () => {
  it('texto usa modelos que existen en Groq', async () => {
    answer = () => ok('{"ok":true}');
    const { requestGroqJson, GROQ_TEXT_MODELS } = await load();
    expect(await requestGroqJson('rutina')).toBe('{"ok":true}');
    expect(requested[0]).toBe(GROQ_TEXT_MODELS[0]);
    expect(GROQ_TEXT_MODELS).not.toContain('llama-3.3-70b-versatile');
  });

  it('si un modelo ya no existe pasa al siguiente sin reintentar el mismo', async () => {
    const { GROQ_TEXT_MODELS, requestGroqJson, requestGroqText } = await load();
    answer = (model) => (model === GROQ_TEXT_MODELS[0] ? gone() : ok('respuesta'));
    expect(await requestGroqJson('rutina')).toBe('respuesta');
    expect(requested).toEqual([GROQ_TEXT_MODELS[0], GROQ_TEXT_MODELS[1]]);

    requested = [];
    expect(await requestGroqText('hola', 'sistema')).toBe('respuesta');
    expect(requested).toEqual(['openai/gpt-oss-20b']);
  });

  it('el chat empieza por el modelo pequeño y deja el grande para el final', async () => {
    const { GROQ_CHAT_MODELS, requestGroqText } = await load();
    expect(GROQ_CHAT_MODELS).toEqual(['openai/gpt-oss-20b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-120b']);
    answer = (model) => (model === 'openai/gpt-oss-20b' ? gone() : ok('respuesta'));
    expect(await requestGroqText('hola', 'sistema')).toBe('respuesta');
    expect(requested).toEqual(['openai/gpt-oss-20b', 'qwen/qwen3.8-27b']);
  });

  it('si un modelo agotó su cupo (429) pasa al siguiente sin reintentarlo', async () => {
    const { GROQ_TEXT_MODELS, requestGroqJson } = await load();
    answer = (model) =>
      model === GROQ_TEXT_MODELS[0]
        ? new Response(JSON.stringify({ error: { code: 'rate_limit_exceeded' } }), { status: 429 })
        : ok('ok');
    expect(await requestGroqJson('rutina')).toBe('ok');
    expect(requested).toEqual([GROQ_TEXT_MODELS[0], GROQ_TEXT_MODELS[1]]);
  });

  it('a qwen le pide una respuesta corta para no pasar su cupo de salida', async () => {
    vi.stubEnv('GROQ_TEXT_MODELS', 'qwen/qwen3.8-27b');
    const bodies: Record<string, unknown>[] = [];
    vi.mocked(fetch).mockImplementation(async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body)));
      return ok('x');
    });
    const { requestGroqJson } = await load();
    await requestGroqJson('rutina');
    expect(bodies[0]).toMatchObject({ model: 'qwen/qwen3.8-27b', max_tokens: 1000 });
  });

  it('si fallan todos los modelos de texto, falla como antes', async () => {
    answer = () => gone();
    const { requestGroqJson } = await load();
    await expect(requestGroqJson('rutina')).rejects.toThrow('404');
  });

  it('visión usa un modelo que acepta imágenes', async () => {
    answer = () => ok('{"days":[]}');
    const { requestGroqJsonWithVision, GROQ_VISION_MODELS } = await load();
    expect(await requestGroqJsonWithVision('rutina', ['data:image/png;base64,AAAA'])).toBe('{"days":[]}');
    expect(requested).toEqual([GROQ_VISION_MODELS[0]]);
    expect(GROQ_VISION_MODELS.some((m) => m.startsWith('meta-llama/llama-4'))).toBe(false);
  });

  it('las listas se pueden cambiar con variables de entorno sin tocar código', async () => {
    vi.stubEnv('GROQ_TEXT_MODELS', ' nuevo-texto , otro ');
    vi.stubEnv('GROQ_VISION_MODELS', 'nuevo-vision');
    vi.stubEnv('GROQ_CHAT_MODELS', 'nuevo-chat');
    answer = () => ok('x');
    const { GROQ_TEXT_MODELS, GROQ_VISION_MODELS, GROQ_CHAT_MODELS } = await load();
    expect(GROQ_TEXT_MODELS).toEqual(['nuevo-texto', 'otro']);
    expect(GROQ_VISION_MODELS).toEqual(['nuevo-vision']);
    expect(GROQ_CHAT_MODELS).toEqual(['nuevo-chat']);
  });
});
