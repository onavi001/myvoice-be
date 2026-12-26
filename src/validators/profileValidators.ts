import { z } from 'zod';
import { newPassword } from './authValidators';
import { LIMITS, limitedList, limitedText } from './limits';

/**
 * PUT /api/profile. Sobre todo comprueba tipos; la contraseña nueva sigue la regla común (vacía = no se cambia).
 * La app manda `goals` como texto o como lista; los campos desconocidos (role, coachId...) se descartan.
 */
export const updateProfileSchema = z.object({
  username: limitedText('Nombre de usuario', 80).optional(),
  email: limitedText('Correo', 254).optional(),
  password: z.union([z.literal(''), newPassword]).optional(),
  oldPassword: z.string().max(200).optional(),
  bio: limitedText('Biografía', 2000).nullish(),
  goals: z.union([limitedText('Objetivos', 2000), limitedList('Objetivos')]).nullish(),
  notes: limitedText('Notas', LIMITS.long).nullish(),
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

const DELETE_ACCOUNT_PASSWORD_MESSAGE = 'Escribe tu contraseña para confirmar';

/**
 * DELETE /api/profile: confirmar con la contraseña actual o, en cuentas creadas con Google (que no conocen su
 * contraseña), con un ID token de Google recién obtenido.
 */
export const deleteAccountSchema = z.union(
  [z.object({ password: z.string().min(1).max(200) }), z.object({ googleIdToken: z.string().min(1).max(4096) })],
  { error: DELETE_ACCOUNT_PASSWORD_MESSAGE }
);

export type DeleteAccountConfirmation = z.infer<typeof deleteAccountSchema>;
