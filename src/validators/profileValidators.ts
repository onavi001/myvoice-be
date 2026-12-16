import { z } from 'zod';
import { newPassword } from './authValidators';

/**
 * PUT /api/profile. Sobre todo comprueba tipos; la contraseña nueva sigue la regla común (vacía = no se cambia).
 * La app manda `goals` como texto o como lista; los campos desconocidos (role, coachId...) se descartan.
 */
export const updateProfileSchema = z.object({
  username: z.string().optional(),
  email: z.string().optional(),
  password: z.union([z.literal(''), newPassword]).optional(),
  oldPassword: z.string().optional(),
  bio: z.string().nullish(),
  goals: z.union([z.string(), z.array(z.string())]).nullish(),
  notes: z.string().nullish(),
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

const DELETE_ACCOUNT_PASSWORD_MESSAGE = 'Escribe tu contraseña para confirmar';

/** DELETE /api/profile: confirmar con la contraseña actual. */
export const deleteAccountSchema = z.object({
  password: z.string({ error: DELETE_ACCOUNT_PASSWORD_MESSAGE }).min(1, DELETE_ACCOUNT_PASSWORD_MESSAGE).max(200),
});
