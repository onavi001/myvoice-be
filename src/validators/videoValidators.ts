import { z } from 'zod';

const YOUTUBE_HOSTS = [
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
];
const YOUTUBE_ID = /^[\w-]{11}$/;
const OBJECT_ID = /^[a-f\d]{24}$/i;

export const INVALID_VIDEO_URL = 'Ingresa una URL válida (YouTube o .mp4, .webm, .ogg)';

/**
 * Las URLs de video se muestran dentro de un iframe en la app, así que solo se aceptan enlaces http(s) de YouTube
 * con un id de video real (se guardan en su versión embebible) o archivos .mp4/.webm/.ogg. Igual que en la app.
 */
export function normalizeVideoUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  let id: string | null = null;
  if (url.hostname === 'youtu.be') id = url.pathname.split('/')[1] ?? null;
  else if (YOUTUBE_HOSTS.includes(url.hostname)) {
    const [, first, second] = url.pathname.split('/');
    if (first === 'watch') id = url.searchParams.get('v');
    else if (['embed', 'shorts', 'live', 'v'].includes(first)) id = second ?? null;
  } else if (/\.(mp4|webm|ogg)$/i.test(url.pathname)) return url.href;
  return id && YOUTUBE_ID.test(id) ? `https://www.youtube.com/embed/${id}` : null;
}

const videoUrlSchema = z
  .string({ error: 'URL es requerida' })
  .max(2048, INVALID_VIDEO_URL)
  .transform((value, ctx) => {
    const normalized = normalizeVideoUrl(value);
    if (!normalized) {
      ctx.addIssue({ code: 'custom', message: INVALID_VIDEO_URL });
      return z.NEVER;
    }
    return normalized;
  });

/** POST /api/videos */
export const createVideoSchema = z.object({
  url: videoUrlSchema,
  isCurrent: z.boolean().optional(),
});

/** PUT /api/videos/:id (solo admin) */
export const updateVideoSchema = createVideoSchema.partial();

/**
 * Un ejercicio guarda solo ids de Video. La app los manda como id o como video poblado ({ _id, url, ... });
 * ambos se reducen al id. Un objeto sin _id (un video sin crear) se rechaza en vez de fallar al guardar.
 */
export const videoRefSchema = z
  .union([
    z.string().regex(OBJECT_ID, 'Id de video inválido'),
    z.looseObject({ _id: z.string().regex(OBJECT_ID, 'Id de video inválido') }),
  ])
  .transform((ref) => (typeof ref === 'string' ? ref : ref._id));

export type CreateVideoInput = z.infer<typeof createVideoSchema>;
export type UpdateVideoInput = z.infer<typeof updateVideoSchema>;
