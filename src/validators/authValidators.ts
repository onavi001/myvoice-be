import { z } from 'zod';

// Exigir strings impide que un objeto como { "$ne": null } llegue a un filtro de Mongo.
// No se imponen reglas nuevas de formato o longitud para no romper clientes publicados.
const email = z.string().trim().min(1).max(254);
const password = z.string().min(1).max(200);

export const loginSchema = z.object({ email, password });

export const forgotPasswordSchema = z.object({ email });

export const resetPasswordSchema = z.object({ token: z.string().min(1).max(2000), password });

export const signUpSchema = z.object({ username: z.string().trim().min(1).max(80), email, password });
