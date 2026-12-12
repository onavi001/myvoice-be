import { z } from 'zod';

/** Ids que llegan en el cuerpo de las solicitudes de coach. Un string impide inyectar operadores de Mongo. */
export const bodyIdSchema = z.object({ id: z.string().min(1).max(64) });
