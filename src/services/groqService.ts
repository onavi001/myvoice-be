import { GROQ_API_KEY, GROQ_TEXT_TIMEOUT_MS, GROQ_VISION_TIMEOUT_MS } from '../config';
import { recordAiRequest, recordModelCall } from './aiCallStatsService';

interface GroqChatResponse {
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
}

type GroqTextMessage = {
  role: 'system' | 'user';
  content: string;
};

type GroqVisionContentPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };

type GroqVisionMessage = {
  role: 'system' | 'user';
  content: string | GroqVisionContentPart[];
};

/** Lista de modelos de una variable de entorno ("a, b"), o la de por defecto. */
function modelList(envValue: string | undefined, fallback: string[]): string[] {
  const fromEnv = (envValue ?? '')
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean);
  return fromEnv.length ? fromEnv : fallback;
}

/**
 * Modelos en orden de preferencia. Groq retira modelos sin aviso (en diciembre de 2026 ya no estaban
 * llama-3.3-70b-versatile ni los llama-4 de visión y toda la IA caía a los respaldos): si uno falla se prueba el
 * siguiente, y las listas se cambian con GROQ_TEXT_MODELS y GROQ_VISION_MODELS sin desplegar código.
 */
export const GROQ_TEXT_MODELS = modelList(process.env.GROQ_TEXT_MODELS, [
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b',
  'qwen/qwen3.8-27b',
]);
/**
 * El chat empieza por el modelo pequeño: responde bien a preguntas cortas y cada modelo tiene su propio cupo diario
 * en Groq, así el grande queda para generar y ajustar rutinas. El grande va al final, solo si los otros fallan.
 */
export const GROQ_CHAT_MODELS = modelList(process.env.GROQ_CHAT_MODELS, [
  'openai/gpt-oss-20b',
  'qwen/qwen3.8-27b',
  'openai/gpt-oss-120b',
]);
/** Solo modelos que aceptan imágenes (gpt-oss es solo texto). */
export const GROQ_VISION_MODELS = modelList(process.env.GROQ_VISION_MODELS, ['qwen/qwen3.8-27b']);

/**
 * Tope de respuesta por modelo. En el plan gratis de Groq qwen solo admite 1000 tokens de salida por minuto y
 * rechaza de entrada (429) las peticiones que podrían pasarse si no se indica max_tokens.
 */
const MODEL_MAX_OUTPUT_TOKENS: Record<string, number> = { 'qwen/qwen3.8-27b': 1000 };

/** Por debajo de esto no vale la pena empezar otra llamada: no alcanzaría a responder. */
const MIN_CALL_MS = 1000;

/**
 * Tiempo para la próxima llamada: el de su tipo, recortado a lo que queda hasta `deadline` (epoch ms).
 * 0 si ya no queda tiempo suficiente.
 */
function callTimeout(timeoutMs: number, deadline?: number): number {
  if (deadline === undefined) return timeoutMs;
  const left = deadline - Date.now();
  return left < MIN_CALL_MS ? 0 : Math.min(timeoutMs, left);
}

async function fetchWithTimeout(url: string, options: RequestInit, timeoutMs: number) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

async function requestGroqCompletion(
  messages: GroqTextMessage[] | GroqVisionMessage[],
  temperature: number,
  model: string,
  timeoutMs: number,
  deadline?: number
): Promise<string | null> {
  if (!GROQ_API_KEY) return null;

  const maxTokens = MODEL_MAX_OUTPUT_TOKENS[model];
  const payload = {
    model,
    temperature,
    messages,
    ...(maxTokens ? { max_tokens: maxTokens } : {}),
  };

  // Retry simple para mejorar resiliencia ante fallos transitorios.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const attemptTimeout = callTimeout(timeoutMs, deadline);
    if (attemptTimeout === 0) return null;
    let response: Response;
    try {
      response = await fetchWithTimeout(
        'https://api.groq.com/openai/v1/chat/completions',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${GROQ_API_KEY}`,
          },
          body: JSON.stringify(payload),
        },
        attemptTimeout
      );
    } catch (error) {
      // Tiempo agotado o error de red.
      await recordModelCall(model, 'failed');
      throw error;
    }

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      console.error(`[Groq] ${model} status ${response.status}:`, errBody.slice(0, 500));
      await recordModelCall(
        model,
        response.status === 429 ? 'rateLimited' : response.status === 404 ? 'notFound' : 'failed',
        response.headers
      );
      // 404: el modelo ya no existe; 429: se acabó su cupo (cada modelo tiene el suyo). Reintentar el mismo no
      // sirve: que se pruebe el siguiente de la lista.
      if (attempt === 1 || response.status === 404 || response.status === 429) {
        throw new Error(`Groq request failed with status ${response.status}`);
      }
      continue;
    }

    let content: unknown;
    try {
      const json = (await response.json()) as GroqChatResponse;
      content = json?.choices?.[0]?.message?.content;
    } catch (error) {
      await recordModelCall(model, 'failed', response.headers);
      throw error;
    }
    const answered = Boolean(content) && typeof content === 'string';
    await recordModelCall(model, answered ? 'ok' : 'failed', response.headers);
    if (answered) return content as string;
  }

  return null;
}

/**
 * Prueba los modelos de texto en orden hasta que uno responda. Si todos fallan, lanza el último error, como cuando
 * había un solo modelo (quien llama ya lo atiende y usa su respaldo).
 */
async function requestTextWithFallback(
  messages: GroqTextMessage[],
  temperature: number,
  deadline?: number,
  models: string[] = GROQ_TEXT_MODELS
): Promise<string | null> {
  if (!GROQ_API_KEY) return null;
  let lastError: unknown = null;
  for (const model of models) {
    if (callTimeout(GROQ_TEXT_TIMEOUT_MS, deadline) === 0) break;
    try {
      const content = await requestGroqCompletion(messages, temperature, model, GROQ_TEXT_TIMEOUT_MS, deadline);
      if (content) {
        await recordAiRequest('text', true);
        return content;
      }
    } catch (error) {
      lastError = error;
      console.error(`[Groq] Text model ${model} failed:`, error);
    }
  }
  await recordAiRequest('text', false);
  if (lastError) throw lastError;
  return null;
}

/** `deadline` (epoch ms, opcional): no se empiezan llamadas ni reintentos que terminarían después. */
export async function requestGroqJson(prompt: string, deadline?: number): Promise<string | null> {
  return requestTextWithFallback(
    [
      {
        role: 'system',
        content: 'Eres un entrenador experto. Devuelves solo JSON valido.',
      },
      {
        role: 'user',
        content: prompt,
      },
    ],
    0.5,
    deadline
  );
}

export async function requestGroqJsonWithVision(
  prompt: string,
  imageDataUrls: string[],
  deadline?: number
): Promise<string | null> {
  if (!GROQ_API_KEY || imageDataUrls.length === 0) return null;

  const userContent: GroqVisionContentPart[] = [
    { type: 'text', text: prompt },
    ...imageDataUrls.slice(0, 5).map((url) => ({
      type: 'image_url' as const,
      image_url: { url },
    })),
  ];

  const messages: GroqVisionMessage[] = [
    {
      role: 'system',
      content:
        'Eres un entrenador experto. Analizas fotos o capturas de rutinas de entrenamiento. Devuelves SOLO un objeto JSON valido, sin markdown.',
    },
    {
      role: 'user',
      content: userContent,
    },
  ];

  for (const model of GROQ_VISION_MODELS) {
    if (callTimeout(GROQ_VISION_TIMEOUT_MS, deadline) === 0) break;
    try {
      const content = await requestGroqCompletion(messages, 0.2, model, GROQ_VISION_TIMEOUT_MS, deadline);
      if (content) {
        await recordAiRequest('vision', true);
        return content;
      }
    } catch (error) {
      console.error(`[Groq] Vision model ${model} failed:`, error);
    }
  }

  await recordAiRequest('vision', false);
  return null;
}

/** Respuesta en texto libre para el chat: usa GROQ_CHAT_MODELS (el modelo pequeño primero). */
export async function requestGroqText(prompt: string, systemInstruction: string): Promise<string | null> {
  return requestTextWithFallback(
    [
      {
        role: 'system',
        content: systemInstruction,
      },
      {
        role: 'user',
        content: prompt,
      },
    ],
    0.4,
    undefined,
    GROQ_CHAT_MODELS
  );
}
