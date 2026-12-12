import { z } from 'zod';

/**
 * PUT /api/profile. Solo comprueba tipos: no agrega reglas nuevas para no romper clientes publicados.
 * La app manda `goals` como texto o como lista; los campos desconocidos (role, coachId...) se descartan.
 */
export const updateProfileSchema = z.object({
  username: z.string().optional(),
  email: z.string().optional(),
  password: z.string().optional(),
  oldPassword: z.string().optional(),
  bio: z.string().nullish(),
  goals: z.union([z.string(), z.array(z.string())]).nullish(),
  notes: z.string().nullish(),
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
