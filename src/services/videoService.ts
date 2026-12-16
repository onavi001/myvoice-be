import Video from '../models/Video';
import VideoSearchCache from '../models/VideoSearchCache';

type ServiceError = { ok: false; status: number; message: string; details?: unknown };
type ServiceOk<T> = { ok: true; data: T };
type ServiceResult<T> = ServiceOk<T> | ServiceError;

type VideoResult = { url: string; isCurrent: boolean };

/** Misma búsqueda aunque cambien mayúsculas o espacios. */
const normalizeQuery = (exerciseName: string) => exerciseName.trim().replace(/\s+/g, ' ').toLowerCase();

const toVideoResults = (urls: string[]): VideoResult[] => urls.map((url, idx) => ({ url, isCurrent: idx === 0 }));

// La caché nunca debe impedir buscar: si falla, se consulta a YouTube como antes.
async function readCachedSearch(query: string): Promise<string[] | null> {
  try {
    const cached = await VideoSearchCache.findOne({ query }).select('urls').lean();
    return cached ? cached.urls : null;
  } catch (error) {
    console.error('[videos] No se pudo leer la caché de búsquedas:', error);
    return null;
  }
}

async function saveCachedSearch(query: string, urls: string[]): Promise<void> {
  try {
    await VideoSearchCache.updateOne({ query }, { $set: { urls, createdAt: new Date() } }, { upsert: true });
  } catch (error) {
    console.error('[videos] No se pudo guardar la búsqueda en caché:', error);
  }
}

export async function searchVideosService(exerciseName: string): Promise<ServiceResult<VideoResult[]>> {
  const YOUTUBE_API_KEY = process.env.YOUTUBE_API_KEY || process.env.NEXT_PUBLIC_YOUTUBE_API_KEY || '';
  if (!YOUTUBE_API_KEY) return { ok: false, status: 500, message: 'Falta configurar YOUTUBE_API_KEY en el backend' };

  const query = normalizeQuery(exerciseName);
  const cachedUrls = await readCachedSearch(query);
  if (cachedUrls) return { ok: true, data: toVideoResults(cachedUrls) };

  const response = await fetch(
    `https://www.googleapis.com/youtube/v3/search?part=snippet&q=${encodeURIComponent(
      `${exerciseName} tecnica de ejercicio en español`
    )}&type=video&maxResults=5&key=${YOUTUBE_API_KEY}`
  );

  if (!response.ok) {
    const upstreamError = await response.text();
    return { ok: false, status: 502, message: 'Error al consultar YouTube', details: upstreamError };
  }

  const data = (await response.json()) as { items?: Array<{ id?: { videoId?: string } }> };
  const urls = (data.items ?? [])
    .map((item) => item.id?.videoId)
    .filter((videoId): videoId is string => typeof videoId === 'string' && videoId !== '')
    .map((videoId) => `https://www.youtube.com/embed/${videoId}`);
  await saveCachedSearch(query, urls);
  return { ok: true, data: toVideoResults(urls) };
}

export async function createVideoService(input: {
  url?: string;
  isCurrent?: boolean;
}): Promise<ServiceResult<unknown>> {
  const { url, isCurrent } = input;
  if (!url) return { ok: false, status: 400, message: 'URL es requerida' };
  const video = new Video({ url, isCurrent });
  await video.save();
  return { ok: true, data: video };
}

export async function updateVideoService(
  id: string,
  input: { url?: string; isCurrent?: boolean }
): Promise<ServiceResult<unknown>> {
  const { url, isCurrent } = input;
  const video = await Video.findByIdAndUpdate(id, { url, isCurrent }, { new: true, runValidators: true });
  if (!video) return { ok: false, status: 404, message: 'Video no encontrado' };
  return { ok: true, data: video };
}

export async function deleteVideoService(id: string): Promise<ServiceResult<{ id: string }>> {
  const video = await Video.findByIdAndDelete(id);
  if (!video) return { ok: false, status: 404, message: 'Video no encontrado' };
  return { ok: true, data: { id } };
}
