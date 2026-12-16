import { z } from 'zod';

// Exigir strings impide que un objeto como { "$ne": null } llegue a un filtro de Mongo.
const email = z.string().trim().toLowerCase().min(1).max(254);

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

export const loginSchema = z.object({ email, password });

export const forgotPasswordSchema = z.object({ email });

export const resetPasswordSchema = z.object({ token: z.string().min(1).max(2000), password: newPassword });

export const signUpSchema = z.object({ username: z.string().trim().min(1).max(80), email, password: newPassword });
