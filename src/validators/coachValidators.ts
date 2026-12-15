import { z } from 'zod';
import { isObjectIdString } from '../utils/objectId';

/** Ids que llegan en el cuerpo de las solicitudes de coach. Un string impide inyectar operadores de Mongo. */
export const bodyIdSchema = z.object({ id: z.string().refine(isObjectIdString) });
