import { z } from 'zod';

/** Una sesión real no llega a tanto; el tope evita que un cliente roto o malicioso infle los conteos. */
const MAX_COUNT = 500;
const count = z.number().int().min(0).max(MAX_COUNT);

export const handsFreeEventSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('tipShown') }),
  z.strictObject({ type: z.literal('start'), source: z.enum(['button', 'tip']) }),
  z.strictObject({
    type: z.literal('end'),
    commands: z.strictObject({
      done: count.optional(),
      next: count.optional(),
      previous: count.optional(),
      repeat: count.optional(),
      moreTime: count.optional(),
    }),
    unrecognized: count,
    error: z.enum(['permission', 'unavailable']).optional(),
  }),
]);

export type HandsFreeEvent = z.infer<typeof handsFreeEventSchema>;
