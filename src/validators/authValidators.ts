import { z } from 'zod';

// Exigir strings impide que un objeto como { "$ne": null } llegue a un filtro de Mongo.
// Para entrar o recuperar la contraseña no se exige el formato: hay cuentas antiguas con correos sin él.
const email = z.string().trim().toLowerCase().min(1).max(254);

/** Forma mínima de un correo: algo@dominio.ext, sin espacios. La misma regla que usa la app. */
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const EMAIL_RULE_MESSAGE = 'Ingresa un correo válido';

/** Correo nuevo (registro): además debe tener forma de correo. */
const newEmail = email.regex(EMAIL_PATTERN, EMAIL_RULE_MESSAGE);

// Para entrar vale cualquier contraseña guardada: las cuentas creadas antes de la regla siguen pudiendo entrar.
const password = z.string().min(1).max(200);

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_RULE_MESSAGE = `La contraseña debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres`;

/** Contraseña nueva (registro, restablecimiento o cambio): mínimo 8 caracteres de cualquier tipo. */
export const newPassword = z
  .string()
  .min(PASSWORD_MIN_LENGTH, PASSWORD_RULE_MESSAGE)
  .max(200, 'La contraseña no puede tener más de 200 caracteres');

/** El mensaje de la regla si el fallo está en la contraseña, para mostrarlo en lugar del genérico. */
export const passwordIssueMessage = (issues: z.core.$ZodIssue[]): string | undefined =>
  issues.find((issue) => issue.path[0] === 'password' && issue.code !== 'invalid_type')?.message;

/** El mensaje de la regla del correo si el fallo es su formato. */
export const emailIssueMessage = (issues: z.core.$ZodIssue[]): string | undefined =>
  issues.find((issue) => issue.path[0] === 'email' && issue.message === EMAIL_RULE_MESSAGE)?.message;

export const loginSchema = z.object({ email, password });

export const forgotPasswordSchema = z.object({ email });

export const resetPasswordSchema = z.object({ token: z.string().min(1).max(2000), password: newPassword });

export const signUpSchema = z.object({
  username: z.string().trim().min(1).max(80),
  email: newEmail,
  password: newPassword,
});

export const googleLoginSchema = z.object({ idToken: z.string().min(1).max(5000) });
