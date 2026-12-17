import { Request, Response } from 'express';
import { sendError, sendSuccess } from '../utils/apiResponse';
import {
  forgotPasswordSchema,
  loginSchema,
  passwordIssueMessage,
  resetPasswordSchema,
} from '../validators/authValidators';
import { issueResetPassword, loginUser, updatePasswordWithResetToken, verifyAuthToken } from '../services/authService';

export const login = async (req: Request, res: Response) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return sendError(res, 400, 'Correo y contraseña son requeridos');
  const { email, password } = parsed.data;
  try {
    const result = await loginUser(email, password);
    if (!result.ok) return sendError(res, result.status, result.message);
    return sendSuccess(res, 200, 'Login exitoso', result.data);
  } catch (error) {
    return sendError(res, 500, 'Error en login');
  }
};

export const verifyToken = async (req: Request, res: Response) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return sendError(res, 401, 'No se proporcionó token');
  try {
    const result = await verifyAuthToken(token);
    if (!result.ok) return sendError(res, result.status, result.message);
    return sendSuccess(res, 200, 'Token válido', result.data);
  } catch (error) {
    return sendError(res, 500, 'Error en verify-token');
  }
};

export const forgotPassword = async (req: Request, res: Response) => {
  const parsed = forgotPasswordSchema.safeParse(req.body);
  if (!parsed.success) return sendError(res, 400, 'Correo electrónico requerido');
  const { email } = parsed.data;
  try {
    await issueResetPassword(email);
    return sendSuccess(res, 200, 'Si el correo existe, recibirás un enlace para restablecer tu contraseña');
  } catch (error) {
    console.error('[forgot-password] No se pudo enviar el correo:', error);
    return sendError(res, 500, 'No se pudo enviar el correo. Inténtalo de nuevo en unos minutos.');
  }
};

export const resetPassword = async (req: Request, res: Response) => {
  const parsed = resetPasswordSchema.safeParse(req.body);
  if (!parsed.success)
    return sendError(res, 400, passwordIssueMessage(parsed.error.issues) ?? 'Token y contraseña son requeridos');
  const { token, password } = parsed.data;
  try {
    const result = await updatePasswordWithResetToken(token, password);
    if (!result.ok) return sendError(res, result.status, result.message);
    return sendSuccess(res, 200, 'Contraseña actualizada correctamente');
  } catch (error) {
    return sendError(res, 500, 'Error en reset-password');
  }
};
